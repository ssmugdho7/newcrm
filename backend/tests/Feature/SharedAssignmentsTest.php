<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\LeadForm;
use App\Models\Project;
use App\Models\ProjectVendor;
use App\Models\RecordActivity;
use App\Models\Reminder;
use App\Models\SupportTicket;
use App\Models\User;
use App\Models\Vendor;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Records that several people can be put on at once: who gets in, who is told, and who can change it. */
class SharedAssignmentsTest extends TestCase
{
    use RefreshDatabase;

    private const TICKETS = '/api/v1/support/tickets';

    /** @param list<string> $permissions */
    private function staff(string $name, array $permissions = [], bool $left = false): User
    {
        return User::factory()->create(['role' => UserRole::Staff, 'name' => $name, 'permissions' => $permissions, 'disabled_at' => $left ? now() : null]);
    }

    private function ticket(): SupportTicket
    {
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        return SupportTicket::create(['subject' => 'Leak', 'status' => 'open', 'customer_account_id' => $contact->customer_account_id, 'contact_id' => $contact->id]);
    }

    /** @return list<int> */
    private function told(string $kind): array
    {
        return CrmNotification::query()->where('kind', $kind)->orderBy('id')->pluck('user_id')->map(fn ($id) => (int) $id)->all();
    }

    public function test_everyone_on_a_ticket_can_work_it_and_only_new_people_are_told(): void
    {
        $manager = $this->staff('Mia Manager', [Permissions::SUPPORT_MANAGE]);
        [$ana, $ben, $cal, $out] = [$this->staff('Ana'), $this->staff('Ben'), $this->staff('Cal'), $this->staff('Olga')];
        $ticket = $this->ticket();
        $url = self::TICKETS.'/'.$ticket->id;

        Sanctum::actingAs($manager);
        $this->patchJson($url, ['assignee_ids' => [$ben->id, $ana->id, $manager->id]])->assertOk()
            ->assertJsonPath('data.assignees', [['id' => $ana->id, 'name' => 'Ana'], ['id' => $ben->id, 'name' => 'Ben'], ['id' => $manager->id, 'name' => 'Mia Manager']])
            ->assertJsonPath('data.assigned_to', $ben->id)->assertJsonPath('data.assigned_name', 'Ana, Ben, Mia Manager');
        // Whoever assigns themselves isn't told about it.
        $this->assertEqualsCanonicalizing([$ana->id, $ben->id], $this->told('ticket.assigned'));

        $this->patchJson($url, ['assignee_ids' => [$ana->id, $ben->id, $cal->id]])->assertOk();
        $this->assertEqualsCanonicalizing([$ana->id, $ben->id, $cal->id], $this->told('ticket.assigned'));
        $this->patchJson($url, ['assignee_ids' => [$ana->id, $ana->id]])->assertUnprocessable();
        $this->patchJson($url, ['assignee_ids' => [$ticket->contact_id]])->assertUnprocessable();

        foreach ([$ana, $ben, $cal] as $person) {
            Sanctum::actingAs($person);
            $this->getJson(self::TICKETS)->assertOk()->assertJsonCount(1, 'data');
            $this->patchJson($url, ['priority' => 'high'])->assertOk();
            $this->patchJson($url, ['assignee_ids' => [$person->id]])->assertForbidden();
        }
        Sanctum::actingAs($out);
        $this->getJson(self::TICKETS)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($url)->assertNotFound();

        // The customer's answer reaches everyone on the ticket, and the customer never sees who that is.
        Sanctum::actingAs($ticket->contact);
        $this->postJson($url.'/replies', ['message' => 'Still leaking'])->assertCreated();
        $this->assertEqualsCanonicalizing([$ana->id, $ben->id, $cal->id], $this->told('ticket.reply'));
        $this->getJson($url)->assertOk()->assertJsonMissingPath('data.assignees')->assertJsonMissingPath('data.assigned_name');

        // Changing something else leaves the people alone; an empty list clears them.
        Sanctum::actingAs($manager);
        $this->patchJson($url, ['status' => 'open'])->assertOk()->assertJsonCount(3, 'data.assignees');
        $this->patchJson($url, ['assignee_ids' => []])->assertOk()->assertJsonPath('data.assignees', [])->assertJsonPath('data.assigned_name', null);
        Sanctum::actingAs($ana);
        $this->getJson($url)->assertNotFound();
    }

    public function test_people_who_left_can_stay_on_a_ticket_but_not_be_added_and_are_not_counted_on(): void
    {
        $manager = $this->staff('Mia Manager', [Permissions::SUPPORT_MANAGE]);
        [$ana, $gone] = [$this->staff('Ana'), $this->staff('Gina', left: true)];
        $ticket = $this->ticket();
        $url = self::TICKETS.'/'.$ticket->id;

        Sanctum::actingAs($manager);
        $this->patchJson($url, ['assignee_ids' => [$gone->id]])->assertUnprocessable();
        $ticket->assignTo([$gone->id]);
        // With only a former colleague on it, support managers hear about the answer instead of nobody.
        Sanctum::actingAs($ticket->contact);
        $this->postJson($url.'/replies', ['message' => 'Hello?'])->assertCreated();
        $this->assertSame([$manager->id], $this->told('ticket.reply'));

        Sanctum::actingAs($manager);
        $this->patchJson($url, ['assignee_ids' => [$gone->id, $ana->id]])->assertOk()->assertJsonPath('data.assigned_name', 'Ana, Gina');
        $this->patchJson($url, ['assignee_ids' => [$ana->id]])->assertOk()->assertJsonPath('data.assigned_name', 'Ana');
        $this->patchJson($url, ['assignee_ids' => [$ana->id, $gone->id]])->assertUnprocessable();
    }

    public function test_a_ticket_can_be_opened_for_several_people(): void
    {
        $manager = $this->staff('Mia Manager', [Permissions::SUPPORT_MANAGE]);
        [$ana, $ben] = [$this->staff('Ana'), $this->staff('Ben')];
        $contact = $this->ticket()->contact;
        Sanctum::actingAs($manager);
        $this->postJson(self::TICKETS, ['subject' => 'Call', 'message' => 'Gutter', 'contact_id' => $contact->id, 'assignee_ids' => [$ana->id, $ben->id]])
            ->assertCreated()->assertJsonPath('data.assigned_name', 'Ana, Ben');
        $this->assertEqualsCanonicalizing([$ana->id, $ben->id], $this->told('ticket.assigned'));

        // Customers can't choose who answers them.
        Sanctum::actingAs($contact);
        $id = $this->postJson(self::TICKETS, ['subject' => 'Mine', 'message' => 'Hi', 'assignee_ids' => [$ana->id]])->assertCreated()->json('data.id');
        $this->assertSame([], SupportTicket::findOrFail($id)->activeAssigneeIds());
    }

    public function test_a_lead_can_be_handed_to_other_people(): void
    {
        $owner = $this->staff('Omar');
        [$ana, $ben, $out] = [$this->staff('Ana'), $this->staff('Ben'), $this->staff('Olga')];
        $lead = Lead::factory()->create(['created_by' => $owner->id, 'name' => 'Pat Lead']);
        $url = "/api/v1/leads/{$lead->id}";

        Sanctum::actingAs($out);
        $this->patchJson($url, ['assignee_ids' => [$out->id]])->assertNotFound();

        Sanctum::actingAs($owner);
        $this->patchJson($url, ['assignee_ids' => [$ana->id, $ben->id]])->assertOk()->assertJsonCount(2, 'data.assignees');
        $this->assertEqualsCanonicalizing([$ana->id, $ben->id], $this->told('lead.assigned'));
        $this->assertSame('Assigned the lead to Ana, Ben', RecordActivity::query()->where('record_id', $lead->id)->where('action', 'assigned')->sole()->summary);
        // Editing the details, or saving the same people again, tells nobody and adds no history.
        $this->patchJson($url, ['phone' => '555-0100'])->assertOk()->assertJsonCount(2, 'data.assignees');
        $this->patchJson($url, ['assignee_ids' => [$ben->id, $ana->id]])->assertOk();
        $this->assertCount(2, $this->told('lead.assigned'));
        $this->assertSame(1, RecordActivity::query()->where('action', 'assigned')->count());

        // Anyone working the lead can bring in a colleague; someone who left can't be added.
        Sanctum::actingAs($ana);
        $this->patchJson($url, ['assignee_ids' => [$ana->id, $this->staff('Gina', left: true)->id]])->assertUnprocessable();
        $this->patchJson($url, ['assignee_ids' => [$ben->id]])->assertOk();
        $this->getJson($url)->assertNotFound();
        Sanctum::actingAs($owner);
        $this->patchJson($url, ['assignee_ids' => []])->assertOk()->assertJsonPath('data.assignees', []);
        $this->assertSame('Removed everyone assigned to the lead', RecordActivity::query()->where('action', 'assigned')->latest('id')->first()->summary);
    }

    public function test_leads_from_a_form_and_from_a_file_go_to_everyone_chosen(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        [$ana, $ben, $gone] = [$this->staff('Ana'), $this->staff('Ben'), $this->staff('Gina')];
        Sanctum::actingAs($admin);
        $form = $this->postJson('/api/v1/lead-forms', ['name' => 'Quote', 'source' => 'website', 'status' => 'new', 'fields' => [], 'assignee_ids' => [$ana->id, $ben->id, $gone->id]])
            ->assertCreated()->assertJsonPath('data.assigned_name', 'Ana, Ben, Gina')->json('data');
        $gone->forceFill(['disabled_at' => now()])->save();
        // A change that doesn't mention the people keeps them, also those who left.
        $this->patchJson("/api/v1/lead-forms/{$form['id']}", ['name' => 'Free quote'])->assertOk()->assertJsonCount(3, 'data.assignees');
        $this->patchJson("/api/v1/lead-forms/{$form['id']}", ['assignee_ids' => [$ana->id, $ben->id, $gone->id]])->assertOk();

        $this->app['auth']->forgetGuards();
        $this->getJson("/api/v1/public/lead-forms/{$form['key']}")->assertOk()->assertJsonMissingPath('data.assignees');
        $this->postJson("/api/v1/public/lead-forms/{$form['key']}", ['name' => 'Pat'])->assertCreated();
        $this->assertEqualsCanonicalizing([$ana->id, $ben->id], Lead::query()->where('name', 'Pat')->sole()->assignees()->pluck('users.id')->all());
        $this->assertEqualsCanonicalizing([$ana->id, $ben->id], $this->told('lead.web_form'));

        Sanctum::actingAs($admin);
        $this->post('/api/v1/leads/import', ['file' => UploadedFile::fake()->createWithContent('leads.csv', "Name\nCara\nDan\n"), 'status' => 'new', 'source' => 'website',
            'assignee_ids' => [$ana->id, $ben->id]], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.created', 2);
        foreach (['Cara', 'Dan'] as $name) {
            $this->assertCount(2, Lead::query()->where('name', $name)->sole()->assignees);
        }
        // One notice each for the whole file.
        $this->assertEqualsCanonicalizing([$ana->id, $ben->id], $this->told('lead.assigned'));
        // The form's older single column still names someone, for an earlier release.
        $this->assertSame($ana->id, LeadForm::findOrFail($form['id'])->assigned_to);
    }

    public function test_a_reminder_for_several_people_is_one_each(): void
    {
        $owner = $this->staff('Omar');
        [$ana, $out] = [$this->staff('Ana'), $this->staff('Olga')];
        $lead = Lead::factory()->create(['created_by' => $owner->id]);
        $lead->assignees()->attach($ana);
        $body = ['subject_type' => 'lead', 'subject_id' => $lead->id, 'remind_at' => now()->addDay()->toISOString(), 'note' => 'Call back'];

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/reminders', $body + ['assignee_ids' => [$ana->id, $out->id]])->assertUnprocessable()
            ->assertJsonPath('errors.assignee_ids.0', "Olga can't see this record.");
        $this->assertSame(0, Reminder::count());
        $this->postJson('/api/v1/reminders', $body + ['assignee_ids' => [$owner->id, $ana->id]])->assertCreated()->assertJsonCount(2, 'created');
        $this->postJson('/api/v1/reminders', $body + ['assignee_ids' => []])->assertCreated()->assertJsonPath('data.for.id', $owner->id)->assertJsonCount(1, 'created');

        Sanctum::actingAs($ana);
        $mine = $this->getJson('/api/v1/reminders')->assertOk()->assertJsonCount(1, 'data')->json('data.0');
        $this->patchJson("/api/v1/reminders/{$mine['id']}", ['done' => true])->assertOk();
        // Ana finishing hers leaves both of Omar's open.
        $this->assertSame([$owner->id, $owner->id], Reminder::query()->whereNull('done_at')->pluck('user_id')->all());
    }

    public function test_several_subcontractors_join_a_project_at_once_or_not_at_all(): void
    {
        $buyer = $this->staff('Buyer', [Permissions::PURCHASING_MANAGE, Permissions::PROJECTS_MANAGE]);
        $project = Project::factory()->create();
        $vendor = fn (string $name, string $trade, bool $active = true) => tap(new Vendor, fn (Vendor $vendor) => $vendor
            ->forceFill(['type' => 'subcontractor', 'name' => $name, 'trade' => $trade, 'active' => $active, 'created_by' => $buyer->id])->save());
        [$ace, $volt, $old] = [$vendor('Ace', 'Roofing'), $vendor('Volt', 'Electrical'), $vendor('Old', 'Paint', false)];
        $url = "/api/v1/projects/{$project->id}/vendors";

        Sanctum::actingAs($buyer);
        $this->postJson($url, [])->assertJsonValidationErrors('vendor_ids');
        $this->postJson($url, ['vendor_ids' => [$ace->id, $old->id]])->assertUnprocessable();
        $this->assertSame(0, ProjectVendor::count());
        $this->postJson($url, ['vendor_ids' => [$volt->id, $ace->id], 'scope' => 'Phase one'])->assertCreated()
            ->assertJsonPath('added.0.trade', 'Roofing')->assertJsonPath('added.1.trade', 'Electrical')->assertJsonPath('added.1.scope', 'Phase one');
        $this->postJson($url, ['vendor_ids' => [$ace->id]])->assertJsonValidationErrors('vendor_ids');
        $this->assertSame(2, ProjectVendor::count());
    }
}
