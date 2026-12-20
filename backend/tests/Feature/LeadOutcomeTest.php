<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Lead;
use App\Models\LeadStatus;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LeadOutcomeTest extends TestCase
{
    use RefreshDatabase;

    public function test_stages_marked_won_or_lost_count_as_closed_whatever_their_key(): void
    {
        // The import makes the old "Customer" stage a won stage with its own key.
        LeadStatus::query()->create(['key' => 'customer', 'name' => 'Customer', 'color' => '#22c55e', 'outcome' => 'won', 'position' => 9]);
        LeadStatus::query()->create(['key' => 'junk', 'name' => 'Junk', 'color' => '#999999', 'outcome' => 'lost', 'position' => 10]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $open = Lead::factory()->create(['created_by' => $admin->id, 'status' => 'qualified', 'name' => 'Still open']);
        Lead::factory()->create(['created_by' => $admin->id, 'status' => 'customer', 'name' => 'Became a customer']);
        Lead::factory()->create(['created_by' => $admin->id, 'status' => 'won', 'name' => 'Won']);
        Lead::factory()->create(['created_by' => $admin->id, 'status' => 'junk', 'name' => 'Junk lead']);
        Sanctum::actingAs($admin);

        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.metrics.won_leads', 2)->assertJsonPath('data.metrics.leads', 4);
        $this->assertSame([$open->id], array_column($this->getJson('/api/v1/appointment-options')->assertOk()->json('data.leads'), 'id'));
    }
}
