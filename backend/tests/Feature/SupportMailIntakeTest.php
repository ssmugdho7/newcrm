<?php

namespace Tests\Feature;

use App\Enums\SupportTicketStatus;
use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SupportDepartment;
use App\Models\SupportTicket;
use App\Models\User;
use App\Support\SupportMailIntake;
use DirectoryTree\ImapEngine\FileMessage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SupportMailIntakeTest extends TestCase
{
    use RefreshDatabase;

    private int $sequence = 0;

    private function email(string $from, string $subject, string $body, array $headers = [], array $attachments = []): FileMessage
    {
        $id = '<m'.(++$this->sequence).'@mail.example.test>';
        $head = array_merge(["From: {$from}", 'To: help@smartchoice.test', "Subject: {$subject}", "Message-ID: {$id}", 'Date: Sat, 05 Dec 2026 10:00:00 +0000', 'MIME-Version: 1.0'], $headers);
        if ($attachments === []) {
            return new FileMessage(implode("\r\n", [...$head, 'Content-Type: text/plain; charset=utf-8', '', $body, '']));
        }
        $parts = ['--b1', 'Content-Type: text/plain; charset=utf-8', '', $body];
        foreach ($attachments as $name => $contents) {
            array_push($parts, '--b1', "Content-Type: application/octet-stream; name=\"{$name}\"", "Content-Disposition: attachment; filename=\"{$name}\"",
                'Content-Transfer-Encoding: base64', '', chunk_split(base64_encode($contents)));
        }

        return new FileMessage(implode("\r\n", [...$head, 'Content-Type: multipart/mixed; boundary="b1"', '', ...$parts, '--b1--', '']));
    }

    private function setUpPeople(): array
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $tech = User::factory()->create(['role' => UserRole::Staff, 'email' => 'tech@smartchoice.test']);
        $department = SupportDepartment::query()->create(['name' => 'Service', 'email' => 'help@smartchoice.test']);
        $department->members()->sync([$tech->id]);
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'email' => 'Pat@Customer.test', 'name' => 'Pat']);

        return [$admin, $tech, $department, $contact];
    }

    public function test_a_contact_email_opens_a_ticket_and_a_reply_with_the_number_joins_it(): void
    {
        Storage::fake('local');
        [$admin, $tech, $department, $contact] = $this->setUpPeople();
        $intake = app(SupportMailIntake::class);

        $first = $this->email('Pat <pat@customer.test>', 'Gutter is leaking', "The back gutter drips.\nThanks", [], ['photo.jpg' => 'jpeg-bytes', 'run.exe' => 'MZ']);
        $this->assertSame('ticket', $intake->process($department, $first));
        $ticket = SupportTicket::query()->sole();
        $this->assertSame('Gutter is leaking', $ticket->subject);
        $this->assertSame($contact->id, $ticket->contact_id);
        $this->assertSame($department->id, $ticket->support_department_id);
        $message = $ticket->replies()->sole()->message;
        $this->assertStringContainsString('The back gutter drips.', $message);
        $this->assertStringContainsString('Not attached: run.exe', $message);
        $attachment = DB::table('support_attachments')->sole();
        $this->assertSame('photo.jpg', $attachment->name);
        Storage::disk('local')->assertExists('support-attachments/'.$attachment->blob_id);
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $tech->id, 'kind' => 'ticket.created', 'url' => "/admin/support/{$ticket->id}"]);
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $admin->id, 'kind' => 'ticket.created']);

        // The same email fetched again is not imported twice.
        $this->assertSame('duplicate', $intake->process($department, $first));

        $ticket->update(['status' => SupportTicketStatus::Closed]);
        $reply = $this->email('pat@customer.test', "Re: Gutter is leaking [#{$ticket->id}]", "Still dripping.\n\nOn Fri, Dec 4, 2026 Smart Choice wrote:\n> We will come by.");
        $this->assertSame('reply', $intake->process($department, $reply));
        $this->assertSame(1, SupportTicket::query()->count());
        $this->assertSame(SupportTicketStatus::Open, $ticket->refresh()->status);
        $this->assertSame('Still dripping.', $ticket->replies()->latest('id')->first()->message);

        // The legacy subject style works too.
        $this->assertSame('reply', $intake->process($department, $this->email('pat@customer.test', "[Ticket ID: {$ticket->id}] More", 'Photos tomorrow.')));
        $this->assertSame(3, $ticket->replies()->count());
        $this->assertSame(3, DB::table('support_mail_messages')->count());
    }

    public function test_people_without_an_account_and_answers_to_spanish_and_merged_tickets_find_their_ticket(): void
    {
        [, , $department, $contact] = $this->setUpPeople();
        $intake = app(SupportMailIntake::class);
        $guest = SupportTicket::query()->create(['subject' => 'Decks', 'status' => SupportTicketStatus::AwaitingCustomer, 'guest_name' => 'Pat Doe', 'guest_email' => 'pat@doe.test']);
        $this->assertSame('reply', $intake->process($department, $this->email('pat@doe.test', "Re: Decks [#{$guest->id}]", 'Yes please')));
        $this->assertSame(['Yes please', null, false], array_values($guest->replies()->sole()->only(['message', 'author_id', 'from_staff'])));
        $this->assertSame(SupportTicketStatus::Open, $guest->refresh()->status);
        // Only the address the ticket was opened with.
        $this->assertSame('unknown_sender', $intake->process($department, $this->email('other@doe.test', "Re: Decks [#{$guest->id}]", 'Me too')));

        $main = SupportTicket::query()->create(['subject' => 'Leak', 'status' => SupportTicketStatus::Open, 'customer_account_id' => $contact->customer_account_id, 'contact_id' => $contact->id]);
        $merged = SupportTicket::query()->create(['subject' => 'Leak too', 'status' => SupportTicketStatus::Closed, 'customer_account_id' => $contact->customer_account_id, 'contact_id' => $contact->id]);
        $merged->forceFill(['merged_into_id' => $main->id])->save();
        $this->assertSame('reply', $intake->process($department, $this->email('pat@customer.test', "Re: Leak too [n.º {$merged->id}]", 'Sigue goteando')));
        $this->assertSame('Sigue goteando', $main->replies()->sole()->message);
        $this->assertSame(SupportTicketStatus::Closed, $merged->refresh()->status);
    }

    public function test_a_number_for_someone_elses_ticket_opens_a_new_ticket_instead(): void
    {
        [, , $department, $contact] = $this->setUpPeople();
        $other = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $theirs = SupportTicket::query()->create(['subject' => 'Private', 'status' => SupportTicketStatus::Open, 'priority' => 'normal',
            'customer_account_id' => $other->customer_account_id, 'contact_id' => $other->id]);

        $this->assertSame('ticket', app(SupportMailIntake::class)->process($department, $this->email('pat@customer.test', "Re: Private [#{$theirs->id}]", 'Hello')));
        $this->assertSame(0, $theirs->replies()->count());
        $this->assertSame(2, SupportTicket::query()->count());
        $this->assertSame($contact->id, SupportTicket::query()->latest('id')->first()->contact_id);
    }

    public function test_strangers_staff_auto_replies_and_contacts_without_support_never_open_tickets(): void
    {
        [, $tech, $department, $contact] = $this->setUpPeople();
        $intake = app(SupportMailIntake::class);

        $this->assertSame('unknown_sender', $intake->process($department, $this->email('stranger@elsewhere.test', 'Quote please', 'Hi')));
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $tech->id, 'kind' => 'ticket.mail_rejected']);
        $this->assertSame('ignored', $intake->process($department, $this->email('tech@smartchoice.test', 'Internal', 'Hi')));
        $this->assertSame('ignored', $intake->process($department, $this->email('pat@customer.test', 'Out of office', 'Away', ['Auto-Submitted: auto-replied'])));
        $this->assertSame('ignored', $intake->process($department, $this->email('mailer-daemon@mail.example.test', 'Undeliverable', 'Bounce')));
        $this->assertSame('ignored', $intake->process($department, $this->email('help@smartchoice.test', 'Loop', 'Ours')));

        $contact->forceFill(['portal_permissions' => ['invoices']])->save();
        $this->assertSame('not_allowed', $intake->process($department, $this->email('pat@customer.test', 'Help', 'Hi')));
        $this->assertSame(0, SupportTicket::query()->count());
    }

    public function test_only_administrators_set_up_the_mailbox_and_the_password_is_never_shown(): void
    {
        [$admin, $tech, $department] = $this->setUpPeople();
        $settings = ['name' => 'Service', 'mail_enabled' => true, 'imap_host' => 'mail.example.test', 'imap_port' => 993, 'imap_encryption' => 'ssl',
            'imap_username' => 'help@smartchoice.test', 'imap_folder' => 'INBOX'];

        $this->withToken($tech->createToken('t')->plainTextToken);
        $this->patchJson("/api/v1/support/departments/{$department->id}", $settings + ['imap_password' => 'secret'])->assertForbidden();
        $this->getJson('/api/v1/support/departments')->assertOk()->assertJsonPath('data.0.mail', null);
        $this->postJson("/api/v1/support/departments/{$department->id}/mail-check")->assertForbidden();

        $this->app['auth']->forgetGuards();
        $this->withToken($admin->createToken('t')->plainTextToken);
        $this->patchJson("/api/v1/support/departments/{$department->id}", $settings)->assertJsonValidationErrors('imap_password');
        $this->patchJson("/api/v1/support/departments/{$department->id}", ['imap_host' => 'bad host/'] + $settings)->assertJsonValidationErrors('imap_host');
        $response = $this->patchJson("/api/v1/support/departments/{$department->id}", $settings + ['imap_password' => 'S3cret-pass'])
            ->assertOk()->assertJsonPath('data.mail.password_set', true)->assertJsonPath('data.mail.host', 'mail.example.test');
        $this->assertStringNotContainsString('S3cret-pass', $response->getContent());
        $this->assertNotSame('S3cret-pass', DB::table('support_departments')->value('imap_password'));
        $this->assertSame('S3cret-pass', $department->refresh()->imap_password);

        // Leaving the password blank keeps it; clearing it needs mail turned off.
        $this->patchJson("/api/v1/support/departments/{$department->id}", $settings + ['imap_folder' => 'Support'])->assertOk()->assertJsonPath('data.mail.password_set', true);
        $this->patchJson("/api/v1/support/departments/{$department->id}", ['imap_password_clear' => true] + $settings)->assertJsonValidationErrors('imap_password');
        $this->patchJson("/api/v1/support/departments/{$department->id}", ['mail_enabled' => false, 'imap_password_clear' => true] + $settings)
            ->assertOk()->assertJsonPath('data.mail.password_set', false);
        $this->postJson("/api/v1/support/departments/{$department->id}/mail-check")->assertJsonValidationErrors('imap_host');

        // A host on the server's own network is refused before connecting, and the reason is shown.
        $department->forceFill(['imap_host' => '127.0.0.1', 'imap_password' => 'x'])->save();
        $this->postJson("/api/v1/support/departments/{$department->id}/mail-check")->assertOk()
            ->assertJsonPath('data.mail.error', fn (string $error) => str_contains($error, 'private address'));
    }

    public function test_the_scheduled_command_skips_departments_without_a_mailbox(): void
    {
        $this->artisan('crm:fetch-support-mail')->expectsOutput('No department collects email.')->assertSuccessful();
    }
}
