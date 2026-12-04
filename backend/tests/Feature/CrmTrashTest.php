<?php

namespace Tests\Feature;

use App\Enums\LeadStatus;
use App\Enums\UserRole;
use App\Models\Lead;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CrmTrashTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_trash_and_restore_a_lead_with_its_original_details(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $lead = Lead::factory()->create(['created_by' => $admin->id, 'status' => LeadStatus::Qualified]);
        $lead->assignees()->attach([$admin->id, $staff->id]);
        $this->withToken($admin->createToken('trash-test')->plainTextToken);

        foreach (['delete', ' DELETE ', 'Delete', '', ['DELETE']] as $incorrect) {
            $this->deleteJson("/api/v1/leads/{$lead->id}", ['confirmation' => $incorrect])
                ->assertUnprocessable()->assertJsonValidationErrors('confirmation');
        }
        $this->assertNotSoftDeleted($lead);
        $this->deleteJson("/api/v1/leads/{$lead->id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSoftDeleted($lead);
        $this->getJson('/api/v1/leads')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.metrics.leads', 0);
        $this->getJson('/api/v1/trash')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', $lead->name)
            ->assertJsonPath('data.0.deleted_by', $admin->name);

        $this->postJson("/api/v1/trash/lead/{$lead->id}/restore")->assertNoContent();
        $this->assertNotSoftDeleted($lead);
        $this->getJson('/api/v1/trash')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/leads')->assertOk()->assertJsonPath('data.0.status', 'qualified')
            ->assertJsonCount(2, 'data.0.assignees');
        $this->postJson("/api/v1/trash/lead/{$lead->id}/restore")->assertNotFound();
    }

    public function test_staff_cannot_delete_or_restore_even_their_own_lead(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $lead = Lead::factory()->create(['created_by' => $staff->id]);
        $this->withToken($staff->createToken('trash-test')->plainTextToken);
        $this->deleteJson("/api/v1/leads/{$lead->id}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->getJson('/api/v1/trash')->assertForbidden();
        $this->postJson("/api/v1/trash/lead/{$lead->id}/restore")->assertForbidden();
        $this->assertNotSoftDeleted($lead);
    }
}
