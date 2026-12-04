<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectsTasksTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_creates_a_scoped_project_and_assigns_tasks_to_its_team(): void
    {
        $admin = $this->user(UserRole::Admin);
        $member = $this->user(UserRole::Staff);
        $outside = $this->user(UserRole::Staff);
        $customer = $this->user(UserRole::Customer);
        $account = CustomerAccount::factory()->create();
        $this->loginAs($admin);
        $payload = [
            'name' => 'Stair repair', 'summary' => 'Delivery summary', 'status' => 'planning',
            'client_visible' => true, 'customer_account_id' => $account->id,
        ];
        $this->postJson('/api/v1/projects', $payload + ['member_ids' => [$customer->id]])
            ->assertUnprocessable()->assertJsonValidationErrors(['member_ids.0']);
        $projectId = $this->postJson('/api/v1/projects', $payload + ['member_ids' => [$member->id]])
            ->assertCreated()->assertJsonPath('data.members.0.id', $member->id)->json('data.id');
        $task = [
            'project_id' => $projectId, 'name' => 'Order materials', 'description' => 'Internal notes',
            'status' => 'not_started', 'due_on' => '2027-01-05', 'client_visible' => false,
        ];
        $this->postJson('/api/v1/tasks', $task + ['assignee_ids' => [$outside->id]])
            ->assertUnprocessable()->assertJsonValidationErrors('assignee_ids');
        $this->assertDatabaseCount('tasks', 0);
        $taskId = $this->postJson('/api/v1/tasks', $task + ['assignee_ids' => [$member->id]])
            ->assertCreated()->assertJsonPath('data.assignees.0.id', $member->id)->json('data.id');
        unset($payload['customer_account_id']);
        $this->putJson('/api/v1/projects/'.$projectId, $payload + ['member_ids' => []])
            ->assertUnprocessable()->assertJsonValidationErrors('member_ids');
        $this->assertDatabaseHas('project_members', ['project_id' => $projectId, 'user_id' => $member->id]);

        $this->loginAs($outside);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/tasks/'.$taskId)->assertNotFound();
        $this->patchJson('/api/v1/tasks/'.$taskId.'/status', ['status' => 'completed'])->assertNotFound();

        $this->loginAs($member);
        $this->getJson('/api/v1/projects/'.$projectId)->assertOk();
        $this->getJson('/api/v1/tasks/'.$taskId)->assertOk();
        $this->patchJson('/api/v1/tasks/'.$taskId.'/status', ['status' => 'in_progress'])
            ->assertOk()->assertJsonPath('data.status', 'in_progress');
        $this->deleteJson('/api/v1/tasks/'.$taskId, ['confirmation' => 'DELETE'])->assertForbidden();
    }

    public function test_customer_project_detail_respects_account_visibility_and_task_fields(): void
    {
        $account = CustomerAccount::factory()->create();
        $customer = $this->user(UserRole::Customer, $account->id);
        $project = Project::factory()->create(['customer_account_id' => $account->id]);
        $other = Project::factory()->create();
        $hidden = Project::factory()->create(['customer_account_id' => $account->id, 'client_visible' => false]);
        $task = $project->tasks()->create([
            'name' => 'Public work item', 'description' => 'Confidential', 'client_visible' => true,
        ]);
        $project->tasks()->create(['name' => 'Internal work item']);
        $this->loginAs($customer);
        $this->getJson('/api/v1/projects')->assertForbidden();
        $this->getJson('/api/v1/portal/projects')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/portal/projects/'.$project->id)->assertOk()
            ->assertJsonCount(1, 'data.tasks')
            ->assertJsonPath('data.tasks.0.id', $task->id)
            ->assertJsonMissingPath('data.tasks.0.description')
            ->assertJsonMissingPath('data.tasks.0.assignees');
        $this->getJson('/api/v1/portal/projects/'.$other->id)->assertNotFound();
        $this->getJson('/api/v1/portal/projects/'.$hidden->id)->assertNotFound();
    }

    public function test_trashing_and_restoring_a_project_preserves_its_tasks_and_their_trash_state(): void
    {
        $this->loginAs($this->user(UserRole::Admin));
        $project = Project::factory()->create();
        $task = $project->tasks()->create(['name' => 'Keep this task']);
        $removed = $project->tasks()->create(['name' => 'Already trashed']);
        $this->deleteJson('/api/v1/tasks/'.$removed->id, ['confirmation' => 'DELETE'])->assertNoContent();
        $this->deleteJson('/api/v1/projects/'.$project->id, ['confirmation' => ' DELETE '])->assertUnprocessable();
        $this->deleteJson('/api/v1/projects/'.$project->id, ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/tasks')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/trash?type=project')->assertOk()->assertJsonPath('data.0.id', $project->id);
        $this->postJson('/api/v1/trash/project/'.$project->id.'/restore')->assertNoContent();
        $this->getJson('/api/v1/tasks')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $task->id);
        $this->assertSoftDeleted(Task::class, ['id' => $removed->id]);
    }

    private function user(UserRole $role, ?int $customerAccountId = null): User
    {
        return User::factory()->create(['role' => $role, 'customer_account_id' => $customerAccountId]);
    }

    private function loginAs(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('projects-tasks-test')->plainTextToken);
    }
}
