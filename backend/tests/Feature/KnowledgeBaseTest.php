<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\KnowledgeBaseArticle;
use App\Models\KnowledgeBaseGroup;
use App\Models\User;
use App\Support\Permissions;
use App\Support\SafeHtml;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class KnowledgeBaseTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function signedOut(): void
    {
        $this->app['auth']->forgetGuards();
        $this->withoutToken();
    }

    private function group(string $name, bool $active = true): KnowledgeBaseGroup
    {
        return KnowledgeBaseGroup::query()->create(['name' => $name, 'slug' => KnowledgeBaseArticle::uniqueSlug('knowledge_base_groups', $name), 'active' => $active]);
    }

    private function article(KnowledgeBaseGroup $group, string $subject, array $extra = []): KnowledgeBaseArticle
    {
        return KnowledgeBaseArticle::query()->create($extra + [
            'knowledge_base_group_id' => $group->id,
            'subject' => $subject,
            'slug' => KnowledgeBaseArticle::uniqueSlug('knowledge_base_articles', $subject),
            'body' => '<p>About '.$subject.'</p>',
        ]);
    }

    public function test_reading_needs_the_view_grant_and_changes_need_the_manage_grant(): void
    {
        $group = $this->group('Getting started');
        $staffOnly = $this->article($group, 'Call script', ['staff_only' => true]);
        $plain = User::factory()->create(['role' => UserRole::Staff]);
        $reader = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::KNOWLEDGE_BASE_VIEW]]);
        $writer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::KNOWLEDGE_BASE_MANAGE]]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        foreach ([$plain, $customer] as $user) {
            $this->as($user);
            $this->getJson('/api/v1/knowledge-base')->assertForbidden();
            $this->getJson("/api/v1/knowledge-base/articles/{$staffOnly->id}")->assertForbidden();
        }

        $this->as($reader);
        $this->getJson('/api/v1/knowledge-base')->assertOk()->assertJsonPath('data.0.subject', 'Call script')->assertJsonPath('data.0.public', false)
            ->assertJsonPath('groups.0.articles_count', 1);
        $this->getJson("/api/v1/knowledge-base/articles/{$staffOnly->id}")->assertOk()->assertJsonPath('data.body', '<p>About Call script</p>');
        $this->postJson('/api/v1/knowledge-base/articles', ['subject' => 'New', 'knowledge_base_group_id' => $group->id, 'body' => '<p>x</p>'])->assertForbidden();
        $this->patchJson("/api/v1/knowledge-base/articles/{$staffOnly->id}", ['subject' => 'x', 'knowledge_base_group_id' => $group->id, 'body' => 'x'])->assertForbidden();
        $this->postJson('/api/v1/knowledge-base/groups', ['name' => 'Mine'])->assertForbidden();

        // A manage grant includes reading.
        $this->as($writer);
        $this->getJson('/api/v1/knowledge-base')->assertOk();
        $this->postJson('/api/v1/knowledge-base/groups', ['name' => 'Warranties', 'color' => '#FDAB00'])->assertCreated()
            ->assertJsonPath('data.slug', 'warranties')->assertJsonPath('data.color', '#fdab00');
    }

    public function test_managers_write_articles_with_cleaned_html_and_stable_links(): void
    {
        $group = $this->group('Roofing');
        $other = $this->group('Plumbing');
        $this->article($group, 'How long does a roof last');
        $writer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::KNOWLEDGE_BASE_MANAGE]]);
        $this->as($writer);

        $this->postJson('/api/v1/knowledge-base/articles', ['subject' => 'Empty', 'knowledge_base_group_id' => $group->id, 'body' => '<p> </p><script>x</script>'])
            ->assertJsonValidationErrors('body');
        $this->postJson('/api/v1/knowledge-base/articles', ['subject' => 'Empty', 'knowledge_base_group_id' => 999, 'body' => '<p>Hi</p>'])
            ->assertJsonValidationErrors('knowledge_base_group_id');

        $id = $this->postJson('/api/v1/knowledge-base/articles', [
            'subject' => 'How long does a roof last',
            'knowledge_base_group_id' => $group->id,
            'body' => '<h1>Lifespan</h1><p onclick="steal()">About <b>20 years</b>.</p><script>alert(1)</script><a href="javascript:alert(1)">bad</a><iframe src="https://www.youtube.com/embed/abc"></iframe>',
            'staff_only' => false,
        ])->assertCreated()
            ->assertJsonPath('data.slug', 'how-long-does-a-roof-last-2')
            ->assertJsonPath('data.public', true)
            ->json('data.id');
        $body = KnowledgeBaseArticle::query()->findOrFail($id)->body;
        $this->assertStringContainsString('<h2>Lifespan</h2>', $body);
        $this->assertStringContainsString('<strong>20 years</strong>', $body);
        $this->assertStringContainsString('src="https://www.youtube.com/embed/abc"', $body);
        foreach (['onclick', '<script', 'javascript:', 'alert'] as $unsafe) {
            $this->assertStringNotContainsString($unsafe, $body);
        }
        $this->assertSame($writer->id, KnowledgeBaseArticle::query()->findOrFail($id)->created_by);

        $this->patchJson("/api/v1/knowledge-base/articles/{$id}", ['subject' => 'Roof lifespan', 'knowledge_base_group_id' => $other->id, 'body' => '<p>Updated</p>', 'active' => false])
            ->assertOk()->assertJsonPath('data.subject', 'Roof lifespan')->assertJsonPath('data.slug', 'how-long-does-a-roof-last-2')
            ->assertJsonPath('data.group.name', 'Plumbing')->assertJsonPath('data.public', false);

        $this->getJson('/api/v1/knowledge-base?visibility=hidden')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/knowledge-base?q=updated')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $id);
        $this->getJson('/api/v1/knowledge-base?q=100%25')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/knowledge-base?group={$group->id}")->assertOk()->assertJsonCount(1, 'data');

        $this->deleteJson("/api/v1/knowledge-base/articles/{$id}")->assertJsonValidationErrors('confirmation');
        $this->deleteJson("/api/v1/knowledge-base/articles/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseMissing('knowledge_base_articles', ['id' => $id]);
    }

    public function test_only_empty_groups_can_be_deleted(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $full = $this->group('Full');
        $this->article($full, 'Something');
        $empty = $this->group('Empty');
        $this->as($admin);

        $this->postJson('/api/v1/knowledge-base/groups', ['name' => 'Full'])->assertJsonValidationErrors('name');
        $this->postJson('/api/v1/knowledge-base/groups', ['name' => 'Odd', 'color' => 'red'])->assertJsonValidationErrors('color');
        $this->patchJson("/api/v1/knowledge-base/groups/{$empty->id}", ['name' => 'Empty', 'description' => 'Nothing here', 'color' => '#FDAB00'])->assertOk();
        $this->patchJson("/api/v1/knowledge-base/groups/{$empty->id}", ['name' => 'Still empty'])->assertOk()
            ->assertJsonPath('data.name', 'Still empty')->assertJsonPath('data.description', 'Nothing here')->assertJsonPath('data.color', '#fdab00');
        $this->patchJson("/api/v1/knowledge-base/groups/{$empty->id}", ['name' => 'Empty for now', 'active' => false, 'position' => 3])->assertOk()
            ->assertJsonPath('data.active', false)->assertJsonPath('data.position', 3)->assertJsonPath('data.slug', 'empty');
        $this->deleteJson("/api/v1/knowledge-base/groups/{$full->id}", ['confirmation' => 'DELETE'])->assertJsonValidationErrors('group');
        $this->deleteJson("/api/v1/knowledge-base/groups/{$empty->id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseHas('knowledge_base_groups', ['id' => $full->id]);
    }

    public function test_anyone_reads_published_articles_without_signing_in_and_nothing_else(): void
    {
        $faq = $this->group('FAQ');
        $hiddenGroup = $this->group('Internal', active: false);
        $public = $this->article($faq, 'Paying by card', ['body' => '<p>We take <strong>Visa</strong>.</p>']);
        $this->article($faq, 'Paying by check');
        $staffOnly = $this->article($faq, 'Pricing secrets', ['staff_only' => true]);
        $draft = $this->article($faq, 'Draft article', ['active' => false]);
        $inHiddenGroup = $this->article($hiddenGroup, 'Hidden group article');
        $this->signedOut();

        $this->getJson('/api/v1/public/knowledge-base')->assertOk()
            ->assertJsonCount(1, 'data.groups')
            ->assertJsonPath('data.groups.0.slug', 'faq')
            ->assertJsonPath('data.groups.0.articles_count', 2)
            ->assertJsonPath('data.groups.0.articles.0.slug', 'paying-by-card');

        $this->getJson('/api/v1/public/knowledge-base?q=paying')->assertOk()->assertJsonCount(2, 'data.articles');
        $this->getJson('/api/v1/public/knowledge-base?q=secrets')->assertOk()->assertJsonCount(0, 'data.articles');
        $this->getJson('/api/v1/public/knowledge-base?group=faq')->assertOk()->assertJsonCount(2, 'data.articles')->assertJsonPath('data.group.name', 'FAQ');
        $this->getJson('/api/v1/public/knowledge-base?group=internal')->assertNotFound();

        $this->getJson('/api/v1/public/knowledge-base/articles/paying-by-card')->assertOk()
            ->assertJsonPath('data.body', '<p>We take <strong>Visa</strong>.</p>')
            ->assertJsonPath('data.related.0.slug', 'paying-by-check')
            ->assertJsonMissingPath('data.id');
        $this->assertSame(1, $public->fresh()->views);
        foreach ([$staffOnly, $draft, $inHiddenGroup] as $article) {
            $this->getJson("/api/v1/public/knowledge-base/articles/{$article->slug}")->assertNotFound();
        }
        $this->assertSame(0, $staffOnly->fresh()->views);
    }

    public function test_the_cleaner_keeps_formatting_and_drops_anything_active(): void
    {
        $this->assertSame('', SafeHtml::clean('<script>alert(1)</script><style>p{}</style>'));
        $this->assertSame('<p>Hi <strong>there</strong> café</p><p>Inside</p>', SafeHtml::clean('<p>Hi <b>there</b> café</p><div style="x" onclick="y"><p>Inside</p></div>'));
        $this->assertSame('bad <a href="mailto:a@example.test">mail</a>', SafeHtml::clean('<a href="java&#x09;script:alert(1)">bad</a> <a href="mailto:a@example.test">mail</a>'));
        $this->assertStringContainsString('rel="noopener noreferrer nofollow" target="_blank"', SafeHtml::clean('<a href="https://example.test" target="_self">x</a>'));
        $this->assertSame('', SafeHtml::clean('<img src="http://example.test/a.png" onerror="x"><iframe src="https://evil.example/x"></iframe>'));
        $this->assertStringContainsString('<img src="https://example.test/a.png" alt="A"', SafeHtml::clean('<img src="https://example.test/a.png" alt="A" onerror="x">'));
        $this->assertSame('x', SafeHtml::clean('<a href="/\\evil.example">x</a>'));
        $this->assertSame('Hello & wor…', SafeHtml::text('<p>Hello &amp; <b>world</b></p><p>Again</p>', 12));
    }
}
