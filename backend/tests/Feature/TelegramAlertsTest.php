<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TelegramAlertsTest extends TestCase
{
    use RefreshDatabase;

    private function configure(): void
    {
        config(['services.telegram' => ['bot_token' => '123456:test-token', 'api_base' => 'https://telegram.test']]);
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_settings_are_for_administrators_and_alerts_stay_off_until_the_bot_is_set(): void
    {
        Http::fake();
        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE, Permissions::LEADS_VIEW_ALL]]);
        Sanctum::actingAs($staff);
        $this->getJson('/api/v1/telegram/settings')->assertForbidden();
        $this->putJson('/api/v1/telegram/settings', ['chats' => [], 'events' => []])->assertForbidden();
        $this->postJson('/api/v1/telegram/test', ['chat_id' => '123'])->assertForbidden();

        Sanctum::actingAs($this->admin());
        $this->getJson('/api/v1/telegram/settings')->assertOk()
            ->assertJsonPath('data.configured', false)->assertJsonPath('data.chats', [])
            ->assertJsonPath('data.events.0.key', 'lead_created')->assertJsonPath('data.events.0.enabled', false);
        $this->postJson('/api/v1/telegram/test', ['chat_id' => '123'])->assertStatus(409);

        // Saved settings still send nothing without the bot token.
        $this->putJson('/api/v1/telegram/settings', ['chats' => [['id' => '-1001234567890', 'name' => 'Office']], 'events' => ['lead_created' => true]])->assertOk();
        $this->postJson('/api/v1/leads', ['name' => 'Harbor deck', 'status' => 'new', 'source' => 'website'])->assertCreated();
        Http::assertNothingSent();
    }

    public function test_an_administrator_adds_chats_and_picks_events(): void
    {
        $this->configure();
        Sanctum::actingAs($this->admin());
        $this->putJson('/api/v1/telegram/settings', ['chats' => [['id' => 'not a chat', 'name' => 'x']], 'events' => ['lead_created' => true]])
            ->assertUnprocessable()->assertJsonValidationErrors('chats.0.id');
        $this->putJson('/api/v1/telegram/settings', ['chats' => [], 'events' => ['unknown' => true]])->assertUnprocessable();
        $this->putJson('/api/v1/telegram/settings', ['chats' => array_fill(0, 6, ['id' => '1']), 'events' => []])->assertUnprocessable();

        $this->putJson('/api/v1/telegram/settings', [
            'chats' => [['id' => '-1001234567890', 'name' => 'Office group'], ['id' => '@smartchoicealerts', 'name' => null]],
            'events' => ['lead_created' => true, 'payment_received' => true],
        ])->assertOk()
            ->assertJsonPath('data.configured', true)
            ->assertJsonPath('data.chats.0', ['id' => '-1001234567890', 'name' => 'Office group'])
            ->assertJsonPath('data.chats.1.id', '@smartchoicealerts')
            ->assertJsonPath('data.events.0.enabled', true)
            ->assertJsonPath('data.events.1.enabled', false)
            ->assertJsonPath('data.events.2.enabled', true);
    }

    public function test_the_test_message_and_recent_chats_report_what_telegram_says(): void
    {
        $this->configure();
        Http::fake([
            'telegram.test/bot123456:test-token/sendMessage' => Http::sequence()
                ->push(['ok' => true, 'result' => ['message_id' => 1]])
                ->push(['ok' => false, 'description' => 'Bad Request: chat not found'], 400),
            'telegram.test/bot123456:test-token/getUpdates' => Http::response(['ok' => true, 'result' => [
                ['update_id' => 1, 'message' => ['chat' => ['id' => -100555, 'title' => 'Office group', 'type' => 'supergroup'], 'text' => 'hi']],
                ['update_id' => 2, 'message' => ['chat' => ['id' => 42, 'first_name' => 'Dana', 'last_name' => 'Lee', 'type' => 'private'], 'text' => '/start']],
                ['update_id' => 3, 'message' => ['chat' => ['id' => 42, 'first_name' => 'Dana', 'type' => 'private'], 'text' => 'again']],
            ]]),
        ]);
        Sanctum::actingAs($this->admin());
        $this->postJson('/api/v1/telegram/test', ['chat_id' => '-100555'])->assertOk()->assertJsonPath('data.sent', true);
        Http::assertSent(fn (HttpRequest $request): bool => str_ends_with($request->url(), '/sendMessage')
            && $request['chat_id'] === '-100555' && str_contains($request['text'], 'test alert'));
        $this->postJson('/api/v1/telegram/test', ['chat_id' => '777'])->assertUnprocessable()
            ->assertJsonPath('errors.chat_id.0', 'Telegram refused it: Bad Request: chat not found');

        $this->getJson('/api/v1/telegram/recent-chats')->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0', ['id' => '-100555', 'name' => 'Office group', 'type' => 'supergroup'])
            ->assertJsonPath('data.1.id', '42');
    }

    public function test_alerts_go_to_every_chat_for_the_events_that_are_on(): void
    {
        $this->configure();
        Http::fake(['telegram.test/*' => Http::response(['ok' => true, 'result' => []])]);
        TelegramAlerts::save(['chats' => [['id' => '-100555', 'name' => 'Office'], ['id' => '42', 'name' => 'Owner']],
            'events' => ['lead_created' => true, 'invoice_published' => true, 'payment_received' => true, 'ticket_created' => false, 'booking_requested' => false, 'job_application' => false]], null);
        config(['crm.frontend_url' => 'https://app.example.test']);
        $staff = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Dana', 'permissions' => [Permissions::SALES_MANAGE]]);
        Sanctum::actingAs($staff);

        $lead = $this->postJson('/api/v1/leads', ['name' => 'Harbor deck', 'status' => 'new', 'source' => 'website'])->assertCreated()->json('data.id');
        $this->assertSame(2, collect(Http::recorded())->count());
        Http::assertSent(fn (HttpRequest $request): bool => $request['chat_id'] === '42'
            && $request['text'] === "New lead: Harbor deck\nAdded by Dana · Source: Website\nhttps://app.example.test/admin/leads/{$lead}");

        $account = CustomerAccount::factory()->create(['name' => 'Rivera Homes']);
        $invoice = new SalesDocument;
        $invoice->forceFill([
            'customer_account_id' => $account->id, 'created_by' => $staff->id, 'kind' => 'invoice', 'status' => 'draft', 'title' => 'Roof', 'revision' => 1,
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 125000]], 'total_cents' => 125000, 'subtotal_cents' => 125000,
        ])->save();
        $this->postJson("/api/v1/sales/documents/{$invoice->id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        Http::assertSent(fn (HttpRequest $request): bool => $request['chat_id'] === '-100555'
            && str_starts_with($request['text'], 'Invoice '.$invoice->fresh()->number()." published\nRivera Homes · \$1,250.00"));

        $this->postJson("/api/v1/sales/documents/{$invoice->id}/payments", ['amount_cents' => 50000, 'paid_on' => now()->toDateString(), 'method' => 'check'])->assertCreated();
        Http::assertSent(fn (HttpRequest $request): bool => str_starts_with($request['text'], "Payment received: \$500.00\nRivera Homes · Invoice"));
        $this->assertSame(6, collect(Http::recorded())->count());

        // An event that is off sends nothing, and a Telegram outage never breaks the action.
        Http::fake(['telegram.test/*' => Http::response(['ok' => false, 'description' => 'Too Many Requests'], 429)]);
        $this->postJson('/api/v1/leads', ['name' => 'Porch', 'status' => 'new', 'source' => 'phone'])->assertCreated();
    }
}
