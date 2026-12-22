<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SupportTicket;
use App\Models\User;
use App\Notifications\TicketAnswered;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SupportWorkflowTest extends TestCase
{
    use RefreshDatabase;

    private const ROOT = '/api/v1/support/tickets';

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_attachments_priority_staff_opened_tickets_and_assignment_alerts(): void
    {
        Storage::fake('local');
        Notification::fake();
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $neighbour = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SUPPORT_MANAGE]]);
        $tech = User::factory()->create(['role' => UserRole::Staff]);

        $this->as($contact);
        $id = $this->post(self::ROOT, ['subject' => 'Leak', 'message' => 'See photo', 'priority' => 'high',
            'attachments' => [UploadedFile::fake()->image('leak.jpg'), UploadedFile::fake()->create('IMG_1.heic', 4000, 'image/heic')]], ['Accept' => 'application/json'])
            ->assertCreated()->assertJsonPath('data.priority', 'high')->json('data.id');
        $this->post(self::ROOT, ['subject' => 'x', 'message' => 'y', 'attachments' => [UploadedFile::fake()->create('a.exe', 1)]], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->post(self::ROOT, ['subject' => 'x', 'message' => 'y', 'attachments' => array_fill(0, 6, UploadedFile::fake()->create('a.pdf', 1))], ['Accept' => 'application/json'])->assertUnprocessable();
        $attachment = $this->getJson(self::ROOT."/{$id}")->assertJsonCount(2, 'replies.0.attachments')->json('replies.0.attachments.0.id');
        $this->get(self::ROOT."/{$id}/attachments/{$attachment}")->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');

        $this->as($neighbour);
        $this->getJson(self::ROOT."/{$id}/attachments/{$attachment}")->assertNotFound();
        $this->as($tech);
        $this->getJson(self::ROOT."/{$id}/attachments/{$attachment}")->assertNotFound();
        $this->postJson(self::ROOT, ['subject' => 'Call', 'message' => 'x', 'contact_id' => $contact->id])->assertForbidden();
        $this->getJson('/api/v1/support/tickets/contacts')->assertForbidden();

        // Assigning alerts the new assignee, who can then see the ticket and its files.
        $this->as($manager);
        $this->patchJson(self::ROOT."/{$id}", ['assignee_ids' => [$tech->id], 'priority' => 'urgent'])->assertOk()->assertJsonPath('data.priority', 'urgent');
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $tech->id, 'kind' => 'ticket.assigned']);
        $this->getJson(self::ROOT.'?priority=urgent')->assertJsonCount(1, 'data');

        $this->getJson('/api/v1/support/tickets/contacts?q='.urlencode($contact->name))->assertOk()->assertJsonPath('data.0.id', $contact->id);
        // A support manager logs a phone call as a ticket for the contact; the contact is emailed.
        $this->postJson(self::ROOT, ['subject' => 'Phone: gutter noise', 'message' => 'Customer called about noise.', 'contact_id' => $manager->id])
            ->assertUnprocessable()->assertJsonValidationErrors('contact_id');
        $phoned = $this->postJson(self::ROOT, ['subject' => 'Phone: gutter noise', 'message' => 'Customer called about noise.', 'contact_id' => $contact->id, 'assignee_ids' => [$tech->id]])
            ->assertCreated()->assertJsonPath('data.status', 'awaiting_customer')->json('data.id');
        $this->assertDatabaseHas('support_tickets', ['id' => $phoned, 'contact_id' => $contact->id, 'customer_account_id' => $account->id, 'opened_by' => $manager->id]);
        Notification::assertSentTo($contact, TicketAnswered::class);
        $this->as($contact);
        $this->getJson(self::ROOT."/{$phoned}")->assertOk()->assertJsonPath('replies.0.author', 'Support team');
    }

    public function test_tickets_waiting_on_the_customer_close_after_the_configured_days(): void
    {
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $make = fn (string $status, int $daysAgo) => tap(SupportTicket::create(['subject' => $status, 'status' => $status, 'customer_account_id' => $account->id, 'contact_id' => $contact->id]),
            fn (SupportTicket $ticket) => DB::table('support_tickets')->where('id', $ticket->id)->update(['updated_at' => now()->subDays($daysAgo)]));
        $stale = $make('awaiting_customer', 15);
        $fresh = $make('awaiting_customer', 3);
        $open = $make('open', 30);

        $this->artisan('crm:close-stale-tickets')->expectsOutputToContain('Auto-close is off')->assertSuccessful();
        $this->assertSame('awaiting_customer', $stale->fresh()->status->value);

        config(['crm.ticket_auto_close_days' => 14]);
        $this->artisan('crm:close-stale-tickets')->assertSuccessful();
        $this->assertSame(['closed', 'awaiting_customer', 'open'], [$stale->fresh()->status->value, $fresh->fresh()->status->value, $open->fresh()->status->value]);
    }
}
