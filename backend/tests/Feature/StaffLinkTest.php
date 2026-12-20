<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\StaffLink;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StaffLinkTest extends TestCase
{
    use RefreshDatabase;

    public function test_staff_share_links_and_only_the_owner_or_an_administrator_changes_them(): void
    {
        [$owner, $peer] = User::factory()->count(2)->create(['role' => UserRole::Staff])->all();
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        Sanctum::actingAs($owner);
        $id = $this->postJson('/api/v1/links', ['title' => ' Tampa Glass ', 'url' => 'tampa-glass.example/doors', 'group' => 'Hillsborough', 'tags' => ['Glass', 'glass', ' doors ']])
            ->assertCreated()->assertJsonPath('data.title', 'Tampa Glass')->assertJsonPath('data.url', 'https://tampa-glass.example/doors')
            ->assertJsonPath('data.tags', ['Glass', 'doors'])->json('data.id');
        $private = $this->postJson('/api/v1/links', ['title' => 'My login page', 'phone' => '813-555-0100', 'group' => 'Mine', 'is_private' => true])->assertCreated()->json('data.id');

        Sanctum::actingAs($peer);
        $this->getJson('/api/v1/links')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.can_edit', false)->assertJsonPath('meta.groups', ['Hillsborough']);
        $this->getJson('/api/v1/links?q=GLASS')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/links?q=100%25')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/links?group=Mine')->assertJsonCount(0, 'data');
        $this->patchJson("/api/v1/links/{$id}", ['title' => 'Mine now', 'url' => 'x.example'])->assertForbidden();
        $this->deleteJson("/api/v1/links/{$id}", ['confirmation' => 'DELETE'])->assertForbidden();

        // Private means private: an administrator gets the same 404 as everyone else.
        Sanctum::actingAs($admin);
        $this->patchJson("/api/v1/links/{$private}", ['title' => 'x', 'url' => 'x.example'])->assertNotFound();
        $this->patchJson("/api/v1/links/{$id}", ['title' => 'Tampa Glass Co', 'url' => 'https://tampa-glass.example', 'is_private' => true])
            ->assertOk()->assertJsonPath('data.is_private', false)->assertJsonPath('data.title', 'Tampa Glass Co');
        $this->deleteJson("/api/v1/links/{$id}")->assertUnprocessable();
        $this->deleteJson("/api/v1/links/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSame(1, StaffLink::count());

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]));
        $this->getJson('/api/v1/links')->assertForbidden();
    }

    public function test_only_real_web_addresses_are_kept(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff]));
        foreach (['javascript:alert(1)', 'javascript://x.example/%0aalert(1)', 'N/A', 'two words.example', 'https://user@evil.example', 'ftp://files.example'] as $url) {
            $this->postJson('/api/v1/links', ['title' => 'Bad', 'url' => $url])->assertUnprocessable()->assertJsonValidationErrors('url');
        }
        $this->postJson('/api/v1/links', ['title' => 'Nothing to open'])->assertUnprocessable()->assertJsonValidationErrors('url');
        $this->postJson('/api/v1/links', ['title' => 'Only a note', 'notes' => 'Ask for Dana'])->assertCreated()->assertJsonPath('data.url', null);
    }
}
