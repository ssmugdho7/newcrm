<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TaskFollowersTest extends TestCase
{
    use RefreshDatabase;

    private function notified(User $user, string $kind): int
    {
        return DB::table('crm_notifications')->where('user_id', $user->id)->where('kind', $kind)->count();
    }

    public function test_followers_see_a_to_do_and_hear_about_comments_and_status_changes(): void
    {
        $author = User::factory()->create(['role' => UserRole::Staff]);
        $assignee = User::factory()->create(['role' => UserRole::Staff]);
        $follower = User::factory()->create(['role' => UserRole::Staff]);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $customer = User::factory()->create(['role' => UserRole::Customer]);

        Sanctum::actingAs($author);
        $base = ['name' => 'Order shingles', 'status' => 'not_started', 'client_visible' => false, 'assignee_ids' => [$assignee->id]];
        $this->postJson('/api/v1/tasks', $base + ['follower_ids' => [$customer->id]])->assertJsonValidationErrors('follower_ids');
        $id = $this->postJson('/api/v1/tasks', $base + ['follower_ids' => [$follower->id]])->assertCreated()
            ->assertJsonPath('data.followers.0.id', $follower->id)->json('data.id');

        Sanctum::actingAs($follower);
        $this->getJson("/api/v1/tasks/{$id}")->assertOk();
        $this->getJson('/api/v1/tasks?standalone=1')->assertOk()->assertJsonCount(1, 'data');

        Sanctum::actingAs($assignee);
        $this->postJson("/api/v1/tasks/{$id}/comments", ['body' => 'Supplier is out until Tuesday.'])->assertCreated();
        $this->patchJson("/api/v1/tasks/{$id}/status", ['status' => 'in_progress'])->assertOk();
        $this->assertSame(1, $this->notified($follower, 'task.comment'));
        $this->assertSame(1, $this->notified($follower, 'task.status'));
        $this->assertSame(0, $this->notified($assignee, 'task.status'), 'not the person who made the change');

        // Editing the task without follower_ids keeps them; the author can change them and status changes are announced.
        Sanctum::actingAs($author);
        $this->putJson("/api/v1/tasks/{$id}", ['status' => 'review'] + $base)->assertOk()->assertJsonCount(1, 'data.followers');
        $this->assertSame(2, $this->notified($follower, 'task.status'));
        $this->assertSame(1, $this->notified($assignee, 'task.status'));

        // Anyone who can't see the task can't follow it; unfollowing takes a to-do away from a follower.
        Sanctum::actingAs($outsider);
        $this->postJson("/api/v1/tasks/{$id}/follow")->assertNotFound();
        Sanctum::actingAs($follower);
        $this->deleteJson("/api/v1/tasks/{$id}/follow")->assertOk()->assertJsonPath('data.following', false);
        $this->getJson("/api/v1/tasks/{$id}")->assertNotFound();
        Sanctum::actingAs($customer);
        $this->postJson("/api/v1/tasks/{$id}/follow")->assertForbidden();
    }

    public function test_project_task_followers_come_from_the_project_team_and_members_can_follow_themselves(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['projects.manage']]);
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $project = Project::factory()->create();
        $project->members()->attach([$member->id]);

        Sanctum::actingAs($manager);
        $base = ['project_id' => $project->id, 'name' => 'Tear-off', 'status' => 'not_started', 'client_visible' => false];
        $this->postJson('/api/v1/tasks', $base + ['follower_ids' => [$outsider->id]])->assertJsonValidationErrors('follower_ids');
        $id = $this->postJson('/api/v1/tasks', $base)->assertCreated()->json('data.id');

        Sanctum::actingAs($member);
        $this->postJson("/api/v1/tasks/{$id}/follow")->assertOk()->assertJsonPath('data.followers.0.id', $member->id);
        $this->postJson("/api/v1/tasks/{$id}/follow")->assertOk()->assertJsonCount(1, 'data.followers');

        Sanctum::actingAs($manager);
        $this->postJson("/api/v1/tasks/{$id}/comments", ['body' => 'Dumpster arrives at 8.'])->assertCreated();
        $this->assertSame(1, $this->notified($member, 'task.comment'));

        Sanctum::actingAs($outsider);
        $this->postJson("/api/v1/tasks/{$id}/follow")->assertNotFound();
    }
}
