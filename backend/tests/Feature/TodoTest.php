<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Todo;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TodoTest extends TestCase
{
    use RefreshDatabase;

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    public function test_staff_keep_a_private_list_that_moves_between_to_do_in_progress_and_done(): void
    {
        $crew = User::factory()->create(['role' => UserRole::Staff]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->authenticate($crew);
        $this->postJson('/api/v1/todos', ['body' => ''])->assertUnprocessable()->assertJsonValidationErrors('body');
        $this->postJson('/api/v1/todos', ['body' => 'Call', 'status' => 'someday'])->assertUnprocessable()->assertJsonValidationErrors('status');
        $first = $this->postJson('/api/v1/todos', ['body' => '  Order tile  '])->assertCreated()
            ->assertJsonPath('data.body', 'Order tile')->assertJsonPath('data.status', 'todo')->assertJsonPath('data.done_at', null)->json('data.id');
        $second = $this->postJson('/api/v1/todos', ['body' => 'Call the inspector'])->assertCreated()->json('data.id');
        // New items go on top of their column.
        $this->getJson('/api/v1/todos')->assertOk()->assertJsonPath('data.0.id', $second)->assertJsonPath('data.1.id', $first)
            ->assertJsonPath('meta.statuses.doing', 'In progress')->assertJsonPath('meta.done_total', 0);

        $this->patchJson("/api/v1/todos/{$first}", ['status' => 'doing'])->assertOk()->assertJsonPath('data.status', 'doing');
        $done = $this->patchJson("/api/v1/todos/{$first}", ['status' => 'done', 'body' => 'Order grey tile'])->assertOk()
            ->assertJsonPath('data.body', 'Order grey tile')->json('data');
        $this->assertNotNull($done['done_at']);
        $this->getJson('/api/v1/todos')->assertJsonPath('meta.done_total', 1);
        // Back to to-do clears the finished time.
        $this->patchJson("/api/v1/todos/{$first}", ['status' => 'todo'])->assertOk()->assertJsonPath('data.done_at', null);

        // Reorder puts the given items in this order in one column, moving them there if needed.
        $third = $this->postJson('/api/v1/todos', ['body' => 'Send invoice', 'status' => 'doing'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/todos/reorder', ['status' => 'todo', 'ids' => [$first, $third, $second]])->assertOk()
            ->assertJsonPath('data.0.id', $first)->assertJsonPath('data.1.id', $third)->assertJsonPath('data.2.id', $second)
            ->assertJsonPath('data.1.status', 'todo');
        $this->postJson('/api/v1/todos/reorder', ['status' => 'done', 'ids' => [$second]])->assertOk();
        $this->assertSame('done', Todo::find($second)->status);
        $this->assertNotNull(Todo::find($second)->done_at);
        $this->postJson('/api/v1/todos/reorder', ['status' => 'todo', 'ids' => [$first, $first]])->assertUnprocessable();

        // Nobody else sees or changes the list, administrators included, and customers have no list.
        $mine = $this->postJson('/api/v1/todos', ['body' => 'Private'])->json('data.id');
        $this->authenticate($admin);
        $this->getJson('/api/v1/todos')->assertOk()->assertJsonCount(0, 'data');
        $this->patchJson("/api/v1/todos/{$mine}", ['body' => 'Changed'])->assertNotFound();
        $this->postJson('/api/v1/todos/reorder', ['status' => 'done', 'ids' => [$mine]])->assertNotFound();
        $this->deleteJson("/api/v1/todos/{$mine}", ['confirmation' => 'DELETE'])->assertNotFound();
        $this->assertSame('Private', Todo::find($mine)->body);
        $this->authenticate(User::factory()->create(['role' => UserRole::Customer]));
        $this->getJson('/api/v1/todos')->assertForbidden();
        $this->postJson('/api/v1/todos', ['body' => 'Nope'])->assertForbidden();

        // Deleting needs the typed confirmation.
        $this->authenticate($crew);
        $this->deleteJson("/api/v1/todos/{$mine}")->assertUnprocessable();
        $this->deleteJson("/api/v1/todos/{$mine}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertNull(Todo::find($mine));
    }
}
