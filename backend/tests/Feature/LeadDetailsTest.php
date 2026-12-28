<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Lead;
use App\Models\LeadStatus;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LeadDetailsTest extends TestCase
{
    use RefreshDatabase;

    private function signIn(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('test')->plainTextToken);
    }

    public function test_administrators_manage_statuses_and_sources_and_staff_only_read_them(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);

        $this->signIn($staff);
        $this->getJson('/api/v1/lead-catalog')->assertOk()->assertJsonCount(5, 'data.statuses')->assertJsonCount(4, 'data.sources');
        $this->postJson('/api/v1/lead-statuses', ['name' => 'Site visit', 'color' => '#123456', 'outcome' => 'open'])->assertForbidden();

        $this->signIn($admin);
        $status = $this->postJson('/api/v1/lead-statuses', ['name' => 'Site visit', 'color' => '#123456', 'outcome' => 'open'])
            ->assertCreated()->assertJsonPath('data.key', 'site_visit')->json('data');
        $this->postJson('/api/v1/lead-sources', ['name' => 'Facebook'])->assertCreated()->assertJsonPath('data.key', 'facebook');
        $this->postJson('/api/v1/lead-statuses', ['name' => 'Bad', 'color' => 'red', 'outcome' => 'maybe'])
            ->assertUnprocessable()->assertJsonValidationErrors(['color', 'outcome']);

        $lead = Lead::factory()->create(['status' => 'site_visit']);
        $this->deleteJson('/api/v1/lead-statuses/'.$status['id'])->assertConflict();
        $won = LeadStatus::where('key', 'won')->value('id');
        $this->deleteJson('/api/v1/lead-statuses/'.$won)->assertConflict();
        $this->patchJson('/api/v1/lead-statuses/'.$won, ['outcome' => 'open'])->assertConflict();
        $this->patchJson('/api/v1/lead-statuses/'.$won, ['name' => 'Signed'])->assertOk()->assertJsonPath('data.name', 'Signed');

        $lead->update(['status' => 'new']);
        $this->deleteJson('/api/v1/lead-statuses/'.$status['id'])->assertNoContent();
    }

    public function test_a_new_status_goes_before_won_and_lost_and_a_name_is_only_used_once(): void
    {
        $this->signIn(User::factory()->create(['role' => UserRole::Admin]));
        $names = fn (string $list): array => $this->getJson('/api/v1/lead-catalog')->assertOk()->json("data.{$list}.*.name");

        $insurance = $this->postJson('/api/v1/lead-statuses', ['name' => 'Waiting for insurance', 'color' => '#0ea5e9', 'outcome' => 'open'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/lead-statuses', ['name' => 'Junk', 'color' => '#999999', 'outcome' => 'lost'])->assertCreated();
        $this->assertSame(['New', 'Contacted', 'Qualified', 'Waiting for insurance', 'Won', 'Lost', 'Junk'], $names('statuses'));

        // A new name alone leaves the colour, the place and what it stands for as they were.
        $this->patchJson("/api/v1/lead-statuses/{$insurance}", ['name' => 'Insurance claim'])->assertOk()
            ->assertJsonPath('data.color', '#0ea5e9')->assertJsonPath('data.outcome', 'open')->assertJsonPath('data.key', 'waiting_for_insurance');
        $this->assertSame('Insurance claim', $names('statuses')[3]);
        $this->patchJson("/api/v1/lead-statuses/{$insurance}", ['name' => 'Insurance claim', 'color' => '#111111'])->assertOk();
        $this->patchJson("/api/v1/lead-statuses/{$insurance}", ['name' => 'Won'])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->postJson('/api/v1/lead-statuses', ['name' => 'Contacted', 'color' => '#111111', 'outcome' => 'open'])->assertUnprocessable()->assertJsonValidationErrors('name');

        $sign = $this->postJson('/api/v1/lead-sources', ['name' => 'Yard sign'])->assertCreated()->json('data.id');
        $this->patchJson("/api/v1/lead-sources/{$sign}", ['name' => 'Yard signs'])->assertOk();
        $this->postJson('/api/v1/lead-sources', ['name' => 'Referral'])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->patchJson("/api/v1/lead-sources/{$sign}", ['name' => 'Website'])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->assertSame(['Referral', 'Website', 'Phone', 'Other', 'Yard signs'], $names('sources'));
    }

    public function test_leads_keep_legacy_details_and_custom_statuses(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        LeadStatus::create(['key' => 'site_visit', 'name' => 'Site visit', 'color' => '#123456', 'outcome' => 'open']);
        $this->signIn($staff);

        $id = $this->postJson('/api/v1/leads', [
            'name' => 'Dana Reyes', 'status' => 'site_visit', 'source' => 'referral', 'company' => 'Reyes Roofing',
            'value_cents' => 1250000, 'tags' => ['roof', 'urgent'], 'city' => 'Tampa', 'description' => 'Wants a quote',
        ])->assertCreated()->assertJsonPath('data.company', 'Reyes Roofing')->assertJsonPath('data.tags', ['roof', 'urgent'])->json('data.id');

        $this->postJson('/api/v1/leads', ['name' => 'X', 'status' => 'unknown', 'source' => 'referral'])
            ->assertUnprocessable()->assertJsonValidationErrors('status');
        $this->getJson('/api/v1/leads?q=Reyes%20Roofing')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/leads?status=site_visit')->assertOk()->assertJsonCount(1, 'data');

        $this->patchJson("/api/v1/leads/$id", ['status' => 'qualified'])->assertOk()->assertJsonPath('data.company', 'Reyes Roofing');
        $this->patchJson("/api/v1/leads/$id", ['company' => null, 'value_cents' => 5000, 'is_public' => true])
            ->assertOk()->assertJsonPath('data.company', null)->assertJsonPath('data.value_cents', 5000)->assertJsonPath('data.status', 'qualified');
    }

    public function test_public_leads_are_visible_to_all_staff_but_editable_only_by_their_team(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff]);
        $other = User::factory()->create(['role' => UserRole::Staff]);
        $public = Lead::factory()->create(['created_by' => $owner->id, 'is_public' => true]);
        $private = Lead::factory()->create(['created_by' => $owner->id]);

        $this->signIn($other);
        $this->getJson('/api/v1/leads/'.$public->id)->assertOk();
        $this->getJson('/api/v1/leads/'.$private->id)->assertNotFound();
        $this->patchJson('/api/v1/leads/'.$public->id, ['status' => 'won'])->assertForbidden();
        $this->postJson('/api/v1/leads/'.$public->id.'/notes', ['body' => 'Hi'])->assertForbidden();
        $this->getJson('/api/v1/leads/'.$private->id.'/notes')->assertNotFound();
    }

    public function test_notes_are_kept_per_lead(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Pat Lee']);
        $lead = Lead::factory()->create(['created_by' => $owner->id]);
        $this->signIn($owner);

        $this->postJson("/api/v1/leads/{$lead->id}/notes", ['body' => ''])->assertUnprocessable();
        $this->postJson("/api/v1/leads/{$lead->id}/notes", ['body' => 'Called, wants a visit Tuesday'])->assertCreated()->assertJsonPath('data.author', 'Pat Lee');
        $this->getJson("/api/v1/leads/{$lead->id}/notes")->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.body', 'Called, wants a visit Tuesday');
    }
}
