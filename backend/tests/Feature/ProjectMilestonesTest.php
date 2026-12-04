<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectMilestonesTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_manages_milestones_and_portal_exposes_only_published_account_records(): void
    {
        $account = CustomerAccount::factory()->create();
        $project = Project::factory()->create(['customer_account_id' => $account->id]);
        $outside = Project::factory()->create();
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $project->members()->attach($staff);
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $route = "/api/v1/projects/{$project->id}/milestones";
        $portal = "/api/v1/portal/projects/{$project->id}/milestones";
        $data = ['name' => 'Cabinets arrive', 'due_on' => '2027-01-20', 'status' => 'planned', 'client_visible' => true];

        $this->loginAs($admin);
        $record = $this->postJson($route, $data)->assertCreated()->assertJsonPath('data.due_on', '2027-01-20')->json('data.id');
        $this->postJson($route, ['name' => 'Staff review', 'client_visible' => false] + $data)->assertCreated();
        $this->putJson($route.'/'.$record, ['status' => 'completed'] + $data)->assertOk()->assertJsonPath('data.status', 'completed');
        $this->putJson("/api/v1/projects/{$outside->id}/milestones/{$record}", $data)->assertNotFound();
        $this->deleteJson($route.'/'.$record, ['confirmation' => ' DELETE '])->assertUnprocessable();

        $this->loginAs($staff);
        $this->getJson($route)->assertOk()->assertJsonCount(2, 'data');
        $this->getJson("/api/v1/projects/{$outside->id}/milestones")->assertNotFound();
        $this->postJson($route, $data)->assertForbidden();

        $this->loginAs($customer);
        $this->getJson($portal)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Cabinets arrive');
        $this->getJson("/api/v1/portal/projects/{$outside->id}/milestones")->assertNotFound();

        $this->loginAs($admin);
        $this->deleteJson($route.'/'.$record, ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/trash?type=milestone')->assertOk()->assertJsonPath('data.0.id', $record);
        $this->postJson('/api/v1/trash/milestone/'.$record.'/restore')->assertNoContent();

        $this->loginAs($customer);
        $this->getJson($portal)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.status', 'completed');
    }

    private function loginAs(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('project-milestones-test')->plainTextToken);
    }
}
