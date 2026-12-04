<?php

namespace Tests\Feature;

use App\Enums\LeadStatus;
use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CrmApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_checks_workspace_and_logout_revokes_the_current_token(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);

        $this->postJson('/api/v1/auth/login', [
            'email' => $staff->email, 'password' => 'password', 'area' => 'customer',
        ])->assertUnauthorized();

        $this->postJson('/api/v1/auth/login', [
            'email' => $staff->email, 'password' => 'wrong password', 'area' => 'staff',
        ])->assertUnauthorized();

        $this->assertDatabaseCount('personal_access_tokens', 0);

        $response = $this->postJson('/api/v1/auth/login', [
            'email' => strtoupper($staff->email), 'password' => 'password', 'area' => 'staff',
        ])->assertOk()->assertJsonPath('user.role', 'staff');

        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $this->app['auth']->forgetGuards();
        $this->withToken($response->json('token'))
            ->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.id', $staff->id);

        $this->postJson('/api/v1/auth/logout')->assertNoContent();
        $this->assertDatabaseCount('personal_access_tokens', 0);

        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/auth/me')->assertUnauthorized();
    }

    public function test_expired_token_has_no_access(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $expired = $staff->createToken('old', ['*'], now()->subMinute());

        $this->withToken($expired->plainTextToken)
            ->getJson('/api/v1/dashboard')
            ->assertUnauthorized();
    }

    public function test_login_limits_repeated_attempts_for_the_same_email(): void
    {
        $credentials = [
            'email' => 'nobody@example.test',
            'password' => 'password',
            'area' => 'staff',
        ];

        for ($attempt = 0; $attempt < 8; $attempt++) {
            $this->postJson('/api/v1/auth/login', $credentials)->assertUnauthorized();
        }

        $this->postJson('/api/v1/auth/login', $credentials)->assertTooManyRequests();
    }

    public function test_staff_dashboard_list_and_update_use_the_same_lead_scope(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $createdLead = Lead::factory()->create(['name' => 'Garden Addition', 'created_by' => $staff->id]);
        $assignedLead = Lead::factory()->create(['name' => 'Patio Addition', 'created_by' => $admin->id]);
        $assignedLead->assignees()->attach($staff);
        $outside = Lead::factory()->create(['name' => 'Roof Addition', 'created_by' => $admin->id]);

        $this->authenticate($staff);
        $this->getJson('/api/v1/leads?q=Addition&status=new')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('data.0.id', $assignedLead->id)
            ->assertJsonPath('data.1.id', $createdLead->id);

        $this->getJson('/api/v1/dashboard')
            ->assertOk()
            ->assertJsonPath('data.metrics.leads', 2)
            ->assertJsonCount(2, 'data.recent_leads');

        $this->patchJson("/api/v1/leads/{$outside->id}", ['status' => 'won'])->assertNotFound();
        $this->assertSame(LeadStatus::New, $outside->refresh()->status);

        foreach ([$assignedLead, $createdLead] as $lead) {
            $this->patchJson("/api/v1/leads/{$lead->id}", ['status' => 'qualified'])
                ->assertOk()->assertJsonPath('data.status', 'qualified');
            $this->assertSame(LeadStatus::Qualified, $lead->refresh()->status);
        }

        $this->getJson('/api/v1/leads?q=Patio&status=qualified')
            ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $assignedLead->id);
    }

    public function test_lead_creation_stores_multiple_staff_assignees_and_rejects_customer_accounts(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $customer = User::factory()->create(['role' => UserRole::Customer]);

        $this->authenticate($admin);
        $input = ['name' => 'Kitchen Update', 'status' => 'new', 'source' => 'referral'];

        $this->postJson('/api/v1/leads', $input + ['assignee_ids' => [$customer->id]])
            ->assertUnprocessable()->assertJsonValidationErrors('assignee_ids.0');
        $this->assertDatabaseCount('leads', 0);

        $response = $this->postJson('/api/v1/leads', $input + ['assignee_ids' => [$admin->id, $staff->id]])
            ->assertCreated()->assertJsonPath('data.source', 'referral')->assertJsonCount(2, 'data.assignees');
        $leadId = $response->json('data.id');

        $this->assertDatabaseHas('leads', ['id' => $leadId, 'created_by' => $admin->id]);
        $this->assertDatabaseHas('lead_assignments', ['lead_id' => $leadId, 'user_id' => $admin->id]);
        $this->assertDatabaseHas('lead_assignments', ['lead_id' => $leadId, 'user_id' => $staff->id]);

        $this->getJson('/api/v1/staff')->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_customer_sees_only_their_account_projects_and_cannot_access_staff_data(): void
    {
        $firstAccount = CustomerAccount::factory()->create();
        $otherAccount = CustomerAccount::factory()->create();
        $firstContact = User::factory()->create([
            'role' => UserRole::Customer, 'customer_account_id' => $firstAccount->id,
        ]);
        $secondContact = User::factory()->create([
            'role' => UserRole::Customer, 'customer_account_id' => $firstAccount->id,
        ]);
        $ownProject = Project::factory()->create(['customer_account_id' => $firstAccount->id]);
        Project::factory()->create(['customer_account_id' => $otherAccount->id]);

        foreach ([$firstContact, $secondContact] as $contact) {
            $this->authenticate($contact);
            $this->getJson('/api/v1/portal/projects?customer_account_id='.$otherAccount->id)
                ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $ownProject->id);
            $this->getJson('/api/v1/dashboard')->assertForbidden();
            $this->getJson('/api/v1/staff')->assertForbidden();
            $this->getJson('/api/v1/leads')->assertForbidden();
            $this->postJson('/api/v1/leads', [])->assertForbidden();
        }

        $this->authenticate(User::factory()->create(['role' => UserRole::Admin]));
        $this->getJson('/api/v1/portal/projects')->assertForbidden();
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
