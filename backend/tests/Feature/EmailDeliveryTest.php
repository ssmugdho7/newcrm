<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\SalesDocument;
use App\Models\SupportTicket;
use App\Models\User;
use App\Notifications\CrmAlert;
use App\Notifications\CustomerDocumentMail;
use App\Notifications\TicketAnswered;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class EmailDeliveryTest extends TestCase
{
    use RefreshDatabase;

    private function signIn(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function invoice(CustomerAccount $account, string $status = 'draft', array $extra = []): SalesDocument
    {
        $document = new SalesDocument;
        $document->forceFill($extra + [
            'customer_account_id' => $account->id, 'created_by' => User::factory()->create(['role' => UserRole::Admin])->id,
            'kind' => 'invoice', 'status' => $status, 'title' => 'Roof', 'revision' => 1, 'due_date' => now()->addDays(10)->toDateString(),
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 1000]], 'total_cents' => 1000, 'subtotal_cents' => 1000,
        ])->save();

        return $document;
    }

    public function test_staff_get_bell_notices_by_email_unless_they_turn_it_off(): void
    {
        Notification::fake();
        $author = User::factory()->create(['role' => UserRole::Staff]);
        $keen = User::factory()->create(['role' => UserRole::Staff]);
        $quiet = User::factory()->create(['role' => UserRole::Staff]);
        $this->signIn($quiet);
        $this->patchJson('/api/v1/auth/profile', ['name' => $quiet->name, 'email_notifications' => false])->assertOk()->assertJsonPath('data.email_notifications', false);

        $this->signIn($author);
        $this->postJson('/api/v1/leads', ['name' => 'Lena', 'status' => 'new', 'source' => 'referral', 'assignee_ids' => [$keen->id, $quiet->id, $author->id]])->assertCreated();

        Notification::assertSentTo($keen, CrmAlert::class, fn (CrmAlert $alert) => str_contains($alert->title, 'assigned you a lead') && $alert->url === '/admin/leads/'.Lead::first()->id);
        Notification::assertNotSentTo($quiet, CrmAlert::class);
        Notification::assertNotSentTo($author, CrmAlert::class);
    }

    public function test_publishing_with_notify_emails_only_contacts_who_may_see_invoices(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create();
        $billing = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => ['invoices']]);
        $site = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => ['projects']]);
        $off = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_access_disabled_at' => now()]);
        $invoice = $this->invoice($account);
        $this->signIn(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));

        $this->postJson("/api/v1/sales/documents/{$invoice->id}/send")->assertConflict();
        $this->postJson("/api/v1/sales/documents/{$invoice->id}/transition", ['action' => 'publish', 'revision' => 1, 'notify' => true])->assertOk();

        Notification::assertSentTo($billing, CustomerDocumentMail::class, function (CustomerDocumentMail $mail) use ($billing) {
            $text = implode(' ', $mail->toMail($billing)->introLines);

            return ! $mail->overdue && str_contains($mail->toMail($billing)->actionUrl, '/invoice/') && str_contains($text, 'INV-');
        });
        Notification::assertNotSentTo($site, CustomerDocumentMail::class);
        Notification::assertNotSentTo($off, CustomerDocumentMail::class);
        $this->postJson("/api/v1/sales/documents/{$invoice->id}/send")->assertOk()->assertJsonPath('data.sent', 1);
    }

    public function test_overdue_reminders_are_off_by_default_and_then_sent_at_most_weekly(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create();
        $billing = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => ['invoices']]);
        $this->invoice($account, 'published', ['due_date' => now()->subDays(3)->toDateString()]);
        $this->invoice($account, 'published', ['due_date' => now()->subDays(3)->toDateString(), 'paid_cents' => 1000]);

        $this->artisan('crm:invoice-reminders')->assertSuccessful();
        Notification::assertNothingSent();

        config(['crm.overdue_reminders' => true]);
        $this->artisan('crm:invoice-reminders')->assertSuccessful();
        $this->artisan('crm:invoice-reminders')->assertSuccessful();
        Notification::assertSentToTimes($billing, CustomerDocumentMail::class, 1);
        $this->travel(8)->days();
        $this->artisan('crm:invoice-reminders')->assertSuccessful();
        Notification::assertSentToTimes($billing, CustomerDocumentMail::class, 2);
    }

    public function test_ticket_replies_email_the_customer_and_new_tickets_alert_support(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SUPPORT_MANAGE]]);
        $other = User::factory()->create(['role' => UserRole::Staff]);

        $this->signIn($contact);
        $id = $this->postJson('/api/v1/support/tickets', ['subject' => 'Leak', 'message' => 'Water in the hall'])->assertCreated()->json('data.id');
        Notification::assertSentTo($manager, CrmAlert::class);
        Notification::assertNotSentTo($other, CrmAlert::class);

        $this->signIn($manager);
        $this->postJson("/api/v1/support/tickets/{$id}/replies", ['message' => 'We will visit Monday'])->assertCreated();
        Notification::assertSentTo($contact, TicketAnswered::class, fn (TicketAnswered $mail) => $mail->ticket->is(SupportTicket::find($id))
            && str_ends_with($mail->toMail($contact)->actionUrl, "/portal/support/{$id}"));
    }
}
