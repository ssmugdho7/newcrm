<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StandaloneTaskTest extends TestCase
{
    use RefreshDatabase;

    public function test_staff_keep_their_own_to_dos_and_only_the_right_people_see_them(): void
    {
        $author = User::factory()->create(['role' => UserRole::Staff]);
        $helper = User::factory()->create(['role' => UserRole::Staff]);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['projects.manage']]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()]);
        $account = CustomerAccount::factory()->create();
        $project = Project::factory()->create();

        Sanctum::actingAs($author);
        // Project tasks still need the projects grant.
        $this->postJson('/api/v1/tasks', ['project_id' => $project->id, 'name' => 'x', 'status' => 'not_started', 'client_visible' => false])->assertForbidden();
        $this->postJson('/api/v1/tasks', ['name' => 'Call the supplier', 'status' => 'not_started', 'client_visible' => true, 'customer_account_id' => $account->id, 'assignee_ids' => [$customer->id]])
            ->assertJsonValidationErrors('assignee_ids');
        $id = $this->postJson('/api/v1/tasks', ['name' => 'Call the supplier', 'status' => 'not_started', 'client_visible' => true, 'customer_account_id' => $account->id, 'assignee_ids' => [$helper->id]])
            ->assertCreated()->assertJsonPath('data.project_id', null)->assertJsonPath('data.client_visible', false)
            ->assertJsonPath('data.customer_account.name', $account->name)->assertJsonPath('data.creator.id', $author->id)->json('data.id');
        $this->getJson('/api/v1/tasks?standalone=1')->assertOk()->assertJsonCount(1, 'data');
        $this->putJson("/api/v1/tasks/{$id}", ['name' => 'Call the supplier today', 'status' => 'in_progress', 'client_visible' => false, 'assignee_ids' => [$helper->id]])->assertOk();

        Sanctum::actingAs($helper);
        $this->getJson("/api/v1/tasks/{$id}")->assertOk();
        $this->patchJson("/api/v1/tasks/{$id}/status", ['status' => 'completed'])->assertOk();
        // An assignee who didn't create it can't edit or delete it.
        $this->putJson("/api/v1/tasks/{$id}", ['name' => 'x', 'status' => 'completed', 'client_visible' => false])->assertForbidden();
        $this->deleteJson("/api/v1/tasks/{$id}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->postJson("/api/v1/tasks/{$id}/comments", ['body' => 'Done, they deliver Monday.'])->assertCreated();

        Sanctum::actingAs($outsider);
        $this->getJson("/api/v1/tasks/{$id}")->assertNotFound();
        $this->getJson('/api/v1/tasks')->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($manager);
        $this->getJson("/api/v1/tasks/{$id}")->assertOk()->assertJsonPath('data.status', 'completed');

        Sanctum::actingAs($author);
        $this->deleteJson("/api/v1/tasks/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSoftDeleted(Task::class, ['id' => $id]);
    }
}
