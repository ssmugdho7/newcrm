<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\TrainingArticle;
use App\Models\TrainingBook;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TrainingManualTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function customer(): User
    {
        return User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
    }

    private function book(string $name, bool $everyone = true, bool $customers = false, ?User $creator = null): TrainingBook
    {
        return TrainingBook::query()->create(['name' => $name, 'everyone' => $everyone, 'customer_visible' => $customers, 'created_by' => $creator?->id]);
    }

    private function article(TrainingBook $book, string $title, bool $published = true, bool $customers = false): TrainingArticle
    {
        return TrainingArticle::query()->create(['training_book_id' => $book->id, 'title' => $title, 'body' => "<p>{$title} body</p>", 'published' => $published, 'for_customers' => $customers]);
    }

    public function test_staff_read_open_books_their_own_and_the_ones_they_are_given(): void
    {
        $reader = User::factory()->create(['role' => UserRole::Staff]);
        $other = User::factory()->create(['role' => UserRole::Staff]);
        $open = $this->book('Open book');
        $selected = $this->book('Sales academy', false);
        $selected->members()->attach($reader->id);
        $private = $this->book('Owners only', false);
        $mine = $this->book('My notes', false, false, $reader);
        $visible = $this->article($open, 'Welcome');
        $draft = $this->article($open, 'Unfinished', false);
        $this->article($selected, 'Canvassing script');
        $secret = $this->article($private, 'Server passwords policy');
        $this->article($mine, 'Checklist');
        $this->book('Empty book');

        $this->as($reader);
        $this->getJson('/api/v1/training')->assertOk()->assertJsonPath('can_manage', false)
            ->assertJsonCount(3, 'data')->assertJsonPath('data.1.name', 'Open book')->assertJsonPath('data.1.articles_count', 1)
            ->assertJsonMissingPath('data.0.everyone');
        $this->getJson("/api/v1/training/books/{$selected->id}")->assertOk()->assertJsonPath('data.articles.0.title', 'Canvassing script')->assertJsonMissingPath('data.members');
        $this->getJson("/api/v1/training/books/{$private->id}")->assertNotFound();
        $this->getJson("/api/v1/training/articles/{$secret->id}")->assertNotFound();
        $this->getJson("/api/v1/training/articles/{$draft->id}")->assertNotFound();
        $this->getJson("/api/v1/training/articles/{$visible->id}")->assertOk()->assertJsonPath('data.body', '<p>Welcome body</p>');
        $this->assertSame(1, $visible->refresh()->views);
        $this->getJson('/api/v1/training?q=passwords')->assertOk()->assertJsonCount(0, 'results');
        $this->getJson('/api/v1/training?q=canvassing%20script')->assertOk()->assertJsonCount(1, 'results')->assertJsonPath('results.0.book.name', 'Sales academy');

        $this->as($other);
        $this->getJson('/api/v1/training')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/training/books/{$selected->id}")->assertNotFound();
    }

    public function test_customers_read_only_published_customer_guides_in_books_shown_to_customers(): void
    {
        $guides = $this->book('Your project', true, true);
        $guide = $this->article($guides, 'Preparing your home', true, true);
        $internal = $this->article($guides, 'Estimator notes');
        $this->article($guides, 'Draft guide', false, true);
        $staffBook = $this->book('Staff only');
        $hidden = $this->article($staffBook, 'Not for customers', true, true);

        $this->as($this->customer());
        $this->getJson('/api/v1/training')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.articles_count', 1)->assertJsonPath('can_manage', false);
        $this->getJson("/api/v1/training/books/{$guides->id}")->assertOk()->assertJsonCount(1, 'data.articles')->assertJsonPath('data.articles.0.id', $guide->id);
        $this->getJson("/api/v1/training/articles/{$internal->id}")->assertNotFound();
        $this->getJson("/api/v1/training/articles/{$hidden->id}")->assertNotFound();
        $this->getJson("/api/v1/training/books/{$staffBook->id}")->assertNotFound();
        $this->getJson('/api/v1/training?q=estimator')->assertOk()->assertJsonCount(0, 'results');
        $this->postJson('/api/v1/training/books', ['name' => 'X'])->assertForbidden();
    }

    public function test_training_managers_write_books_and_articles_and_choose_readers(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::TRAINING_MANAGE]]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $reader = User::factory()->create(['role' => UserRole::Staff]);
        $customer = $this->customer();
        $existing = $this->book('Existing');
        $article = $this->article($existing, 'Old');

        $this->as($staff);
        $this->postJson('/api/v1/training/books', ['name' => 'X'])->assertForbidden();
        $this->patchJson("/api/v1/training/books/{$existing->id}", ['name' => 'X'])->assertForbidden();
        $this->postJson('/api/v1/training/articles', ['title' => 'X', 'training_book_id' => $existing->id, 'body' => '<p>x</p>'])->assertForbidden();
        $this->deleteJson("/api/v1/training/articles/{$article->id}", ['confirmation' => 'DELETE'])->assertForbidden();

        $this->as($manager);
        $this->postJson('/api/v1/training/books', ['name' => 'Bad', 'everyone' => false, 'member_ids' => [$customer->id]])->assertUnprocessable()->assertJsonValidationErrors('member_ids.0');
        $bookId = $this->postJson('/api/v1/training/books', ['name' => ' Sales academy ', 'everyone' => false, 'member_ids' => [$reader->id]])
            ->assertCreated()->assertJsonPath('data.name', 'Sales academy')->assertJsonPath('data.members_count', 1)->json('data.id');
        $this->postJson('/api/v1/training/articles', ['title' => 'Empty', 'training_book_id' => $bookId, 'body' => '<script>x()</script>'])->assertUnprocessable()->assertJsonValidationErrors('body');
        $articleId = $this->postJson('/api/v1/training/articles', ['title' => 'Door script', 'training_book_id' => $bookId, 'body' => '<p onclick="x()">Knock <b>twice</b></p>', 'published' => false])
            ->assertCreated()->assertJsonPath('data.body', '<p>Knock <strong>twice</strong></p>')->assertJsonPath('data.published', false)->json('data.id');
        $this->getJson("/api/v1/training/books/{$bookId}")->assertOk()->assertJsonPath('data.members.0.id', $reader->id)->assertJsonPath('data.articles.0.published', false);
        $this->getJson("/api/v1/training/articles/{$articleId}")->assertOk();
        $this->assertSame(0, TrainingArticle::query()->find($articleId)->views);

        $this->as($reader);
        $this->getJson("/api/v1/training/articles/{$articleId}")->assertNotFound();

        $this->as($manager);
        $this->patchJson("/api/v1/training/articles/{$articleId}", ['title' => 'Door script', 'training_book_id' => $bookId, 'body' => '<p>Knock</p>', 'published' => true])->assertOk();
        $this->as($reader);
        $this->getJson("/api/v1/training/articles/{$articleId}")->assertOk();

        $this->as($manager);
        $this->patchJson("/api/v1/training/books/{$bookId}", ['name' => 'Sales academy', 'everyone' => true, 'member_ids' => [$reader->id]])->assertOk()->assertJsonPath('data.members_count', 0);
        $this->deleteJson("/api/v1/training/books/{$bookId}", ['confirmation' => 'DELETE'])->assertUnprocessable()->assertJsonValidationErrors('book');
        $this->deleteJson("/api/v1/training/articles/{$articleId}")->assertUnprocessable();
        $this->deleteJson("/api/v1/training/articles/{$articleId}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->deleteJson("/api/v1/training/books/{$bookId}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseMissing('training_books', ['id' => $bookId]);
    }
}
