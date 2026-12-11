<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WorkLogTest extends TestCase
{
    use RefreshDatabase;

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    public function test_staff_keep_their_own_log_and_team_managers_read_everyone(): void
    {
        $crew = User::factory()->create(['role' => UserRole::Staff]);
        $other = User::factory()->create(['role' => UserRole::Staff]);
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::HR_MANAGE]]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $today = now('America/New_York')->toDateString();
        $entry = ['worked_on' => $today, 'title' => 'Kitchen estimate', 'description' => 'Measured', 'minutes' => 90, 'category' => 'project_task'];

        $this->authenticate($crew);
        $this->postJson('/api/v1/work-log', ['category' => 'gaming'] + $entry)->assertUnprocessable()->assertJsonValidationErrors('category');
        $this->postJson('/api/v1/work-log', ['minutes' => 2000] + $entry)->assertUnprocessable()->assertJsonValidationErrors('minutes');
        $this->postJson('/api/v1/work-log', ['worked_on' => now()->addDays(5)->toDateString()] + $entry)->assertUnprocessable();
        $id = $this->postJson('/api/v1/work-log', $entry)->assertCreated()->assertJsonPath('data.can_change', true)->json('data.id');
        $this->postJson('/api/v1/work-log', ['title' => 'Calls', 'minutes' => null, 'category' => 'other'] + $entry)->assertCreated();
        $this->getJson('/api/v1/work-log')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('meta.minutes', 90)->assertJsonPath('meta.sees_everyone', false);
        // Asking for someone else's log still shows only your own.
        $this->getJson("/api/v1/work-log?user_id={$other->id}")->assertOk()->assertJsonCount(2, 'data');

        $this->authenticate($other);
        $this->getJson('/api/v1/work-log')->assertOk()->assertJsonCount(0, 'data');
        $this->putJson("/api/v1/work-log/{$id}", $entry)->assertNotFound();
        $this->deleteJson("/api/v1/work-log/{$id}", ['confirmation' => 'DELETE'])->assertNotFound();
        $this->authenticate(User::factory()->create(['role' => UserRole::Customer]));
        $this->getJson('/api/v1/work-log')->assertForbidden();

        $this->authenticate($manager);
        $this->getJson("/api/v1/work-log?user_id={$crew->id}")->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.can_change', false);
        $this->getJson('/api/v1/work-log?user_id=')->assertOk()->assertJsonCount(2, 'data');
        $this->putJson("/api/v1/work-log/{$id}", $entry)->assertForbidden();

        $this->authenticate($crew);
        $this->putJson("/api/v1/work-log/{$id}", ['title' => 'Kitchen estimate and quote'] + $entry)->assertOk()->assertJsonPath('data.title', 'Kitchen estimate and quote');
        $this->deleteJson("/api/v1/work-log/{$id}", ['confirmation' => 'yes'])->assertUnprocessable();

        $this->authenticate($admin);
        $this->deleteJson("/api/v1/work-log/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/work-log?from=2026-01-01&to=2025-01-01')->assertUnprocessable();
    }
}
