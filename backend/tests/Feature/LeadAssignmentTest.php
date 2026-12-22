<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\User;
use App\Support\Phrases;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LeadAssignmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_lead_is_assigned_to_several_people_after_it_was_created(): void
    {
        [$owner, $ana, $ben, $outsider] = collect(['Olive', 'Ana', 'Ben', 'Una'])->map(fn (string $name) => User::factory()->create(['role' => UserRole::Staff, 'name' => $name]))->all();
        $customer = User::factory()->create(['role' => UserRole::Customer]);
        $lead = Lead::factory()->create(['created_by' => $owner->id, 'name' => 'Deck job']);
        $url = "/api/v1/leads/{$lead->id}";
        $told = fn (User $person): int => CrmNotification::query()->where('user_id', $person->id)->where('kind', 'lead.assigned')->count();

        Sanctum::actingAs($owner);
        $this->patchJson($url, ['assignee_ids' => [$customer->id]])->assertUnprocessable();
        $this->patchJson($url, ['assignee_ids' => [$ana->id]])->assertOk()->assertJsonCount(1, 'data.assignees');
        $this->patchJson($url, ['assignee_ids' => [$ana->id, $ben->id, $owner->id]])->assertOk()->assertJsonCount(3, 'data.assignees');
        $this->assertSame([1, 1, 0], [$told($ana), $told($ben), $told($owner)], 'only new people are told, never the person who did it');
        $this->patchJson($url, ['name' => 'Deck and stairs'])->assertOk()->assertJsonCount(3, 'data.assignees');

        // An assignee can pass the lead on; somebody who isn't on it can't see or change it.
        Sanctum::actingAs($ben);
        $this->patchJson($url, ['assignee_ids' => [$ana->id]])->assertOk();
        $this->getJson($url)->assertNotFound();
        Sanctum::actingAs($outsider);
        $this->patchJson($url, ['assignee_ids' => [$outsider->id]])->assertNotFound();
        $lead->forceFill(['is_public' => true])->save();
        $this->patchJson($url, ['assignee_ids' => [$outsider->id]])->assertForbidden();

        Sanctum::actingAs($owner);
        $this->patchJson($url, ['assignee_ids' => []])->assertOk()->assertJsonCount(0, 'data.assignees');
        $history = DB::table('record_activities')->where('record_type', 'lead')->where('record_id', $lead->id)->where('action', 'assigned')->orderBy('id')->pluck('summary')->all();
        $this->assertSame(['Assigned the lead to Ana', 'Assigned the lead to Ana, Ben, Olive', 'Assigned the lead to Ana', 'Unassigned the lead'], $history);
        $this->assertSame('Asignó el prospecto a Ana, Ben, Olive', Phrases::history($history[1], 'es'));
    }

    public function test_the_update_keeps_the_person_each_ticket_and_form_already_had(): void
    {
        $migration = require database_path('migrations/2027_02_17_090000_allow_several_assignees.php');
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $migration->down();
        $form = fn (?int $assigned): int => DB::table('lead_forms')->insertGetId(['form_key' => str()->random(40), 'name' => 'Quote', 'source' => 'website', 'status' => 'new', 'fields' => '[]',
            'submit_label' => 'Send', 'success_message' => 'Thanks', 'assigned_to' => $assigned, 'created_by' => $staff->id, 'created_at' => now(), 'updated_at' => now()]);
        [$given, $open] = [$form($staff->id), $form(null)];
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $ticket = DB::table('support_tickets')->insertGetId(['customer_account_id' => $contact->customer_account_id, 'contact_id' => $contact->id, 'subject' => 'Leak', 'status' => 'open',
            'priority' => 'normal', 'assigned_to' => $staff->id, 'created_at' => now(), 'updated_at' => now()]);
        $migration->up();

        $this->assertSame([[$given, $staff->id]], DB::table('lead_form_assignees')->get()->map(fn ($row) => [(int) $row->lead_form_id, (int) $row->user_id])->all());
        $this->assertSame([[$ticket, $staff->id]], DB::table('support_ticket_assignees')->get()->map(fn ($row) => [(int) $row->support_ticket_id, (int) $row->user_id])->all());
        $this->assertNotSame($given, $open);
    }
}
