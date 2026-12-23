<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\RecordTag;
use App\Models\SupportDepartment;
use App\Models\SupportService;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\User;
use App\Notifications\TicketAnswered;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Tickets as in the legacy CRM: counters, filters, bulk changes, merging, notes, services, projects, copies and people without an account. */
class SupportWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private const ROOT = '/api/v1/support/tickets';

    private User $manager;

    private User $tech;

    private User $contact;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SUPPORT_MANAGE, Permissions::PROJECTS_MANAGE], 'name' => 'Mia Manager']);
        $this->tech = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [], 'name' => 'Tom Tech']);
        $this->contact = $this->contact('Carla Rivera');
    }

    private function contact(string $name): User
    {
        return User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id, 'name' => $name]);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    private function ticket(string $subject, array $values = [], ?User $contact = null): SupportTicket
    {
        $contact ??= $this->contact;
        $ticket = SupportTicket::create($values + ['subject' => $subject, 'status' => 'open', 'priority' => 'normal', 'customer_account_id' => $contact->customer_account_id, 'contact_id' => $contact->id]);
        $ticket->replies()->create(['author_id' => $contact->id, 'from_staff' => false, 'message' => "About {$subject}"]);

        return $ticket;
    }

    /** @return list<string> */
    private function subjects(string $query): array
    {
        return collect($this->getJson(self::ROOT.'?'.$query)->assertOk()->json('data'))->pluck('subject')->sort()->values()->all();
    }

    public function test_the_counters_filters_and_file_only_hold_what_each_person_sees(): void
    {
        $service = SupportService::create(['name' => 'Warranty']);
        $leak = $this->ticket('Leak', ['support_service_id' => $service->id, 'priority' => 'urgent']);
        $this->ticket('Bill', ['status' => 'closed']);
        $this->ticket('Paint', ['status' => 'on_hold'], $this->contact('Omar Diaz'));
        $leak->assignTo([$this->tech->id]);
        RecordTag::replace('ticket', $leak->id, ['roof']);

        $this->as($this->manager)->getJson(self::ROOT.'/summary')->assertOk()->assertJsonPath('data.total', 3)
            ->assertJsonPath('data.statuses', ['open' => 1, 'in_progress' => 0, 'awaiting_customer' => 0, 'on_hold' => 1, 'closed' => 1])
            ->assertJsonPath('data.states', ['active' => 2, 'mine' => 0, 'unassigned' => 1, 'merged' => 0]);
        $this->assertSame(['Leak'], $this->subjects("service={$service->id}"));
        $this->assertSame(['Leak', 'Paint'], $this->subjects('state=active&sort=status&direction=asc'));
        $this->assertSame(['Leak'], $this->subjects("member={$this->tech->id}&sort=contact"));
        $this->assertSame(['Leak'], $this->subjects('tag=roof&sort=last_reply'));
        $this->assertSame(['Paint'], $this->subjects('q=omar&sort=department'));
        $this->assertCount(3, $this->subjects('sort=service'));
        $this->getJson(self::ROOT.'?tag=roof')->assertJsonPath('data.0.tags', ['roof'])->assertJsonPath('data.0.last_reply_at', null)->assertJsonPath('data.0.service.name', 'Warranty');
        $file = $this->get(self::ROOT.'/export')->assertOk()->getContent();
        $this->assertStringContainsString('Paint', $file);

        $this->as($this->tech)->getJson(self::ROOT.'/summary')->assertJsonPath('data.total', 1);
        $this->assertStringNotContainsString('Paint', $this->get(self::ROOT.'/export')->assertOk()->getContent());
        // A customer's own list ignores what is only for staff, so nobody can probe it.
        $this->as($this->contact);
        $this->assertSame(['Bill', 'Leak'], $this->subjects('tag=nothing&service=999&state=mine'));
        $this->assertArrayNotHasKey('service', $this->getJson(self::ROOT)->json('data.0'));
        $this->getJson(self::ROOT.'/summary')->assertForbidden();
    }

    public function test_the_new_ticket_form_finds_contacts_and_a_project_counts_its_tickets(): void
    {
        $this->contact('Omar Diaz');
        $account = CustomerAccount::findOrFail($this->contact->customer_account_id);
        $found = fn (array $query): array => $this->getJson(self::ROOT.'/contacts?'.http_build_query($query))->assertOk()->json('data.*.name');
        $this->as($this->manager);
        $this->assertSame(['Carla Rivera'], $found(['customer' => $account->id]));
        $this->assertSame(['Carla Rivera'], $found(['contact' => $this->contact->id]));
        $this->assertSame(['Carla Rivera'], $found(['q' => $account->name]));
        $this->getJson(self::ROOT."/contacts?contact={$this->contact->id}")->assertJsonPath('data.0.customer_account_id', $account->id);

        $project = Project::factory()->create(['customer_account_id' => $account->id]);
        $this->ticket('Leak', ['project_id' => $project->id]);
        $this->getJson("/api/v1/projects/{$project->id}/overview")->assertOk()->assertJsonPath('data.counts.tickets', 1);
        $this->as($this->tech)->getJson(self::ROOT.'/contacts')->assertForbidden();
    }

    public function test_many_tickets_change_at_once_and_only_managers_delete_or_assign(): void
    {
        $department = SupportDepartment::create(['name' => 'Service']);
        $service = SupportService::create(['name' => 'Repairs']);
        [$mine, $other] = [$this->ticket('A'), $this->ticket('B')];
        $mine->assignTo([$this->tech->id]);
        $ids = [$mine->id, $other->id];
        $this->as($this->tech)->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'status' => 'in_progress', 'tags' => ['x']])->assertJsonPath('data', ['changed' => 1, 'kept' => 0]);
        $this->assertSame('open', $other->fresh()->status->value);
        foreach ([['assignee_ids' => [$this->tech->id]], ['support_department_id' => $department->id], ['delete' => true, 'confirmation' => 'DELETE']] as $change) {
            $this->postJson(self::ROOT.'/bulk', ['ids' => $ids] + $change)->assertForbidden();
        }
        $this->as($this->manager)->postJson(self::ROOT.'/bulk', ['ids' => $ids])->assertJsonValidationErrors('ids');
        $this->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'priority' => 'high', 'support_service_id' => $service->id, 'support_department_id' => $department->id, 'tags' => ['y'], 'assignee_ids' => [$this->tech->id]])
            ->assertJsonPath('data', ['changed' => 2, 'kept' => 0]);
        $this->assertSame(['high', $service->id, $department->id], array_values($other->fresh()->only(['priority', 'support_service_id', 'support_department_id'])));
        $this->assertSame(['x', 'y'], RecordTag::of('ticket', $mine->id));
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $this->tech->id, 'kind' => 'ticket.assigned', 'url' => "/admin/support/{$other->id}"]);
        $this->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'delete' => true])->assertJsonValidationErrors('confirmation');
        $this->postJson(self::ROOT.'/bulk', ['ids' => $ids, 'delete' => true, 'confirmation' => 'DELETE'])->assertJsonPath('data.changed', 2);
        $this->assertSame(0, SupportTicket::count());
    }

    public function test_merging_moves_everything_into_the_main_ticket_of_the_same_contact(): void
    {
        Storage::fake('local');
        $main = $this->ticket('Leak', ['cc' => ['a@example.com']]);
        $this->as($this->contact);
        $second = $this->post(self::ROOT, ['subject' => 'Leak again', 'message' => 'Photo', 'attachments' => [UploadedFile::fake()->image('leak.jpg')]], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $stranger = $this->ticket('Other house', [], $this->contact('Omar Diaz'));
        $this->as($this->manager)->postJson('/api/v1/record-notes', ['subject_type' => 'ticket', 'subject_id' => $second, 'body' => 'Send Tom'])->assertCreated();
        $this->postJson('/api/v1/tasks', ['name' => 'Visit', 'status' => 'not_started', 'priority' => 'medium', 'client_visible' => false, 'support_ticket_id' => $second])->assertCreated();
        $this->postJson(self::ROOT.'/merge', ['ids' => [$main->id, $stranger->id], 'into' => $main->id])->assertStatus(409);
        $this->postJson(self::ROOT.'/merge', ['ids' => [$main->id, $second], 'into' => $stranger->id])->assertJsonValidationErrors('into');
        $this->as($this->tech)->postJson(self::ROOT.'/merge', ['ids' => [$main->id, $second], 'into' => $main->id])->assertNotFound();

        $this->as($this->manager)->postJson(self::ROOT.'/merge', ['ids' => [$main->id, $second], 'into' => $main->id, 'status' => 'in_progress'])->assertOk()->assertJsonPath('data.merged', 1);
        $this->getJson(self::ROOT."/{$main->id}")->assertJsonCount(2, 'replies')->assertJsonPath('replies.1.message', 'Photo')->assertJsonCount(1, 'replies.1.attachments')
            ->assertJsonPath('data.status', 'in_progress')->assertJsonPath('data.other_tickets.0.merged_here', true);
        $this->getJson("/api/v1/record-notes?subject_type=ticket&subject_id={$main->id}")->assertJsonPath('data.0.body', 'Send Tom');
        $this->assertSame($main->id, Task::query()->sole()->support_ticket_id);
        $this->getJson(self::ROOT."/{$second}")->assertJsonPath('data.status', 'closed')->assertJsonPath('data.merged_into.id', $main->id);
        $this->postJson(self::ROOT."/{$second}/replies", ['message' => 'Hi'])->assertJsonValidationErrors('message');
        $this->patchJson(self::ROOT."/{$second}", ['status' => 'open'])->assertJsonValidationErrors('status');
        $this->postJson(self::ROOT.'/bulk', ['ids' => [$second], 'status' => 'open'])->assertJsonPath('data', ['changed' => 0, 'kept' => 1]);
        $this->postJson(self::ROOT.'/merge', ['ids' => [$main->id, $second], 'into' => $main->id])->assertStatus(409);
        $this->assertSame(['Leak again'], $this->subjects('state=merged'));
        $this->as($this->contact)->getJson(self::ROOT."/{$second}")->assertJsonPath('data.merged_into.subject', 'Leak');
    }

    public function test_notes_and_reminders_stay_with_the_people_who_see_the_ticket(): void
    {
        $ticket = $this->ticket('Leak');
        $note = ['subject_type' => 'ticket', 'subject_id' => $ticket->id, 'body' => 'Difficult customer'];
        $this->as($this->tech)->postJson('/api/v1/record-notes', $note)->assertNotFound();
        $this->as($this->contact)->getJson("/api/v1/record-notes?subject_type=ticket&subject_id={$ticket->id}")->assertForbidden();
        $this->as($this->manager)->postJson('/api/v1/record-notes', $note)->assertCreated();
        $this->postJson('/api/v1/reminders', ['subject_type' => 'ticket', 'subject_id' => $ticket->id, 'note' => 'Call', 'remind_at' => now()->addDay()->toISOString()])->assertCreated();
        $this->assertStringNotContainsString('Difficult', $this->as($this->contact)->getJson(self::ROOT."/{$ticket->id}")->assertOk()->getContent());
        $this->assertStringNotContainsString('Difficult', $this->as($this->contact)->getJson(self::ROOT."/{$ticket->id}")->getContent());
    }

    public function test_a_ticket_has_a_service_a_project_copies_and_a_status_with_each_answer(): void
    {
        $project = Project::factory()->create(['customer_account_id' => $this->contact->customer_account_id]);
        $foreign = Project::factory()->create(['customer_account_id' => CustomerAccount::factory()->create()->id]);
        $service = SupportService::create(['name' => 'Repairs']);
        $new = ['subject' => 'Gutter', 'message' => 'They called.', 'contact_id' => $this->contact->id, 'support_service_id' => $service->id, 'cc' => ['Boss@Example.com', 'boss@example.com'], 'tags' => ['roof', 'Roof']];
        $this->as($this->manager)->postJson(self::ROOT, $new + ['project_id' => $foreign->id])->assertJsonValidationErrors('project_id');
        $id = $this->postJson(self::ROOT, $new + ['project_id' => $project->id])->assertCreated()->assertJsonPath('data.project.id', $project->id)->json('data.id');
        $this->getJson(self::ROOT."/{$id}")->assertJsonPath('data.cc', ['boss@example.com'])->assertJsonPath('data.contact_id', $this->contact->id);
        $this->assertSame(['roof'], RecordTag::of('ticket', $id));
        Notification::assertSentTo($this->contact, TicketAnswered::class, function (TicketAnswered $mail): bool {
            $message = $mail->toMail($this->contact);

            return $message->cc === [['boss@example.com', null]] && str_contains((string) $message->actionUrl, '/portal/support/');
        });
        $this->postJson(self::ROOT."/{$id}/replies", ['message' => 'On it', 'status' => 'in_progress'])->assertCreated();
        $this->getJson(self::ROOT."?project={$project->id}")->assertJsonPath('data.0.status', 'in_progress')->assertJsonMissingPath('data.1');
        $this->assertNotNull($this->getJson(self::ROOT)->json('data.0.last_reply_at'));
        $this->patchJson(self::ROOT."/{$id}", ['subject' => 'Gutter noise', 'project_id' => $foreign->id])->assertJsonValidationErrors('project_id');
        $this->patchJson(self::ROOT."/{$id}", ['subject' => 'Gutter noise', 'project_id' => null, 'cc' => []])->assertOk()->assertJsonPath('data.subject', 'Gutter noise')->assertJsonPath('data.project', null);
        // The customer can't set a status with an answer.
        $this->as($this->contact)->postJson(self::ROOT."/{$id}/replies", ['message' => 'Thanks', 'status' => 'closed'])->assertCreated();
        $this->assertSame('open', SupportTicket::findOrFail($id)->status->value);
    }

    public function test_somebody_without_an_account_gets_answers_by_email(): void
    {
        $guest = ['subject' => 'Do you do decks?', 'message' => 'Yes we do.', 'guest_name' => 'Pat Doe', 'guest_email' => 'Pat@Example.com'];
        $this->as($this->manager)->postJson(self::ROOT, ['guest_name' => 'Pat'] + $guest + ['contact_id' => $this->contact->id])->assertJsonValidationErrors(['guest_name', 'guest_email']);
        $this->postJson(self::ROOT, ['subject' => 'x', 'message' => 'y'])->assertJsonValidationErrors('contact_id');
        $id = $this->postJson(self::ROOT, $guest)->assertCreated()->assertJsonPath('data.contact', 'Pat Doe')->assertJsonPath('data.guest', true)->json('data.id');
        Notification::assertSentOnDemand(TicketAnswered::class, function (TicketAnswered $mail, array $channels, AnonymousNotifiable $to): bool {
            return $to->routes['mail'] === 'pat@example.com' && $mail->toMail($to)->actionUrl === null;
        });
        $this->getJson(self::ROOT."/{$id}")->assertOk()->assertJsonPath('data.contact_email', 'pat@example.com');
        $this->as($this->contact)->getJson(self::ROOT."/{$id}")->assertNotFound();
    }

    public function test_administrators_keep_the_services(): void
    {
        $this->as($this->manager)->postJson('/api/v1/support/services', ['name' => 'Warranty'])->assertForbidden();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $id = $this->as($admin)->postJson('/api/v1/support/services', ['name' => 'Warranty'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/support/services', ['name' => 'Warranty'])->assertJsonValidationErrors('name');
        $this->patchJson("/api/v1/support/services/{$id}", ['name' => 'Repairs'])->assertOk();
        $ticket = $this->ticket('Leak', ['support_service_id' => $id]);
        $this->getJson('/api/v1/support/services')->assertJsonPath('data.0', ['id' => $id, 'name' => 'Repairs', 'tickets_count' => 1]);
        $this->deleteJson("/api/v1/support/services/{$id}")->assertJsonValidationErrors('confirmation');
        $this->deleteJson("/api/v1/support/services/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertNull($ticket->fresh()->support_service_id);
    }
}
