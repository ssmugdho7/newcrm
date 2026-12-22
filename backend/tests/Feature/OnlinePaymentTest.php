<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\User;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Factory;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OnlinePaymentTest extends TestCase
{
    use RefreshDatabase;

    private const SANDBOX = 'https://connect.squareupsandbox.com/v2/payments';

    private const WEBHOOK_URL = 'https://newcrm.example.test/api/v1/public/webhooks/square';

    private User $admin;

    private CustomerAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->account = CustomerAccount::factory()->create();
    }

    private function enable(): void
    {
        config(['services.square' => [
            'environment' => 'sandbox', 'application_id' => 'sandbox-sq0idb-test', 'location_id' => 'LOC123',
            'access_token' => 'EAAA-test-token', 'webhook_signature_key' => 'sig-key', 'webhook_url' => self::WEBHOOK_URL, 'version' => '2026-11-18',
        ]]);
    }

    private function invoice(array $extra = []): SalesDocument
    {
        Sanctum::actingAs($this->admin);
        $id = $this->postJson('/api/v1/sales/documents', [
            'title' => 'Roof', 'customer_account_id' => $this->account->id, 'kind' => 'invoice', 'issue_date' => '2026-12-01',
            'items' => [['description' => 'Shingles', 'quantity' => 1, 'unit_cents' => 100000]], ...$extra,
        ])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $this->app['auth']->forgetGuards();

        return SalesDocument::query()->findOrFail($id);
    }

    private function link(SalesDocument $invoice): string
    {
        return "/api/v1/public/documents/invoice/{$invoice->id}/{$invoice->public_hash}/payment";
    }

    private function completed(string $id, int $amount, int $invoiceId): array
    {
        return ['payment' => [
            'id' => $id, 'status' => 'COMPLETED', 'location_id' => 'LOC123', 'reference_id' => "invoice-{$invoiceId}",
            'amount_money' => ['amount' => $amount, 'currency' => 'USD'], 'card_details' => ['card' => ['card_brand' => 'VISA', 'last_4' => '1111']],
        ]];
    }

    private function pay(string $url, string $choice = 'balance'): TestResponse
    {
        return $this->postJson($url, ['choice' => $choice, 'source_id' => 'cnon:card-nonce-ok', 'idempotency_key' => (string) Str::uuid()]);
    }

    public function test_payments_stay_off_until_square_is_configured(): void
    {
        $invoice = $this->invoice();
        $this->getJson($this->link($invoice))->assertOk()->assertJsonPath('data.enabled', false)->assertJsonPath('data.square', null);
        $this->pay($this->link($invoice))->assertNotFound();
    }

    public function test_a_customer_pays_the_balance_from_the_invoice_link(): void
    {
        $this->enable();
        $invoice = $this->invoice();
        $this->getJson($this->link($invoice))->assertOk()->assertJsonPath('data.enabled', true)
            ->assertJsonPath('data.choices', [['key' => 'balance', 'label' => 'Pay the balance', 'amount_cents' => 100000]])
            ->assertJsonPath('data.square.application_id', 'sandbox-sq0idb-test')
            ->assertJsonPath('data.square.script_url', 'https://sandbox.web.squarecdn.com/v1/square.js')
            ->assertJsonMissingPath('data.square.access_token');
        $this->getJson("/api/v1/public/documents/invoice/{$invoice->id}/wronghash123/payment")->assertNotFound();
        $this->pay("/api/v1/public/documents/invoice/{$invoice->id}/wronghash123/payment")->assertNotFound();

        Http::fake([self::SANDBOX => Http::response($this->completed('sq-pay-1', 100000, $invoice->id))]);
        $this->pay($this->link($invoice))->assertOk()->assertJsonPath('data.status', 'paid')->assertJsonPath('data.amount_cents', 100000);

        Http::assertSent(fn (HttpRequest $request): bool => $request->url() === self::SANDBOX
            && $request->hasHeader('Authorization', 'Bearer EAAA-test-token') && $request->hasHeader('Square-Version', '2026-11-18')
            && $request['amount_money'] === ['amount' => 100000, 'currency' => 'USD'] && $request['location_id'] === 'LOC123'
            && $request['reference_id'] === "invoice-{$invoice->id}" && $request['source_id'] === 'cnon:card-nonce-ok' && $request['autocomplete'] === true);
        $payment = SalesPayment::query()->sole();
        $this->assertSame(['square', 'sq-pay-1', null, 'Paid online: Visa ending 1111'], [$payment->method, $payment->external_id, $payment->recorded_by, $payment->note]);
        $this->assertSame(100000, $invoice->fresh()->paid_cents);
        $this->assertSame(1, CrmNotification::query()->where('user_id', $this->admin->id)->where('kind', 'invoice.paid_online')->count());

        // Paid in full: nothing left to pay.
        $this->getJson($this->link($invoice))->assertJsonPath('data.enabled', false);
        $this->pay($this->link($invoice))->assertConflict();
        Http::assertSentCount(1);
    }

    public function test_a_scheduled_invoice_offers_the_next_instalment(): void
    {
        $this->enable();
        $invoice = $this->invoice(['schedule' => [['label' => 'Deposit', 'percent_bp' => 3000, 'due_days' => 0], ['label' => 'Balance', 'percent_bp' => 7000]]]);
        $this->getJson($this->link($invoice))->assertJsonPath('data.choices.1', ['key' => 'instalment', 'label' => 'Pay Deposit', 'amount_cents' => 30000]);
        Http::fake([self::SANDBOX => Http::response($this->completed('sq-dep', 30000, $invoice->id))]);
        $this->pay($this->link($invoice), 'instalment')->assertOk();
        Http::assertSent(fn (HttpRequest $request): bool => $request['amount_money']['amount'] === 30000);
        // With the deposit paid, the next instalment is the whole balance, so only the balance is offered.
        $this->getJson($this->link($invoice))->assertJsonCount(1, 'data.choices')->assertJsonPath('data.choices.0.amount_cents', 70000);
    }

    public function test_a_lost_answer_never_claims_the_card_was_not_charged(): void
    {
        $this->enable();
        $invoice = $this->invoice();
        Http::fake([self::SANDBOX => Http::failedConnection()]);
        $this->assertStringNotContainsString('not charged', $this->pay($this->link($invoice))->assertServiceUnavailable()->json('message'));
        // Square refused our own key, so nothing can have been charged.
        Http::swap(new Factory);
        Http::fake([self::SANDBOX => Http::response(['errors' => [['code' => 'UNAUTHORIZED']]], 401)]);
        $this->pay($this->link($invoice))->assertStatus(502);
        $this->assertSame(0, SalesPayment::query()->count());
    }

    public function test_a_declined_card_records_nothing_and_says_why(): void
    {
        $this->enable();
        $invoice = $this->invoice();
        Http::fake([self::SANDBOX => Http::sequence()
            ->push(['errors' => [['category' => 'PAYMENT_METHOD_ERROR', 'code' => 'INSUFFICIENT_FUNDS']]], 402)
            ->push(['errors' => [['code' => 'INTERNAL_SERVER_ERROR']]], 500)]);
        $this->pay($this->link($invoice))->assertUnprocessable()->assertJsonPath('errors.card.0', 'The card was declined for insufficient funds. Try another card.');
        $this->pay($this->link($invoice))->assertServiceUnavailable();
        $this->assertSame(0, SalesPayment::query()->count());
        $this->postJson($this->link($invoice), ['choice' => 'everything', 'source_id' => 'x', 'idempotency_key' => 'nope'])
            ->assertUnprocessable()->assertJsonValidationErrors(['choice', 'idempotency_key']);
    }

    public function test_signed_webhooks_record_a_payment_once(): void
    {
        $this->enable();
        $invoice = $this->invoice();
        $body = json_encode(['type' => 'payment.updated', 'event_id' => 'evt-1', 'data' => ['object' => $this->completed('sq-hook', 25000, $invoice->id)]]);
        $sign = fn (string $content): string => base64_encode(hash_hmac('sha256', self::WEBHOOK_URL.$content, 'sig-key', true));

        $this->call('POST', '/api/v1/public/webhooks/square', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_X_SQUARE_HMACSHA256_SIGNATURE' => 'forged'], $body)->assertForbidden();
        $this->call('POST', '/api/v1/public/webhooks/square', [], [], [], ['CONTENT_TYPE' => 'application/json'], $body)->assertForbidden();
        foreach ([1, 2] as $attempt) {
            $this->call('POST', '/api/v1/public/webhooks/square', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_X_SQUARE_HMACSHA256_SIGNATURE' => $sign($body)], $body)->assertNoContent();
        }
        $this->assertSame(1, SalesPayment::query()->where('external_id', 'sq-hook')->count());
        $this->assertSame(25000, $invoice->fresh()->paid_cents);

        // Another location's payment, or one not for an invoice, is ignored.
        $other = json_encode(['type' => 'payment.updated', 'data' => ['object' => ['payment' => ['location_id' => 'ELSEWHERE'] + $this->completed('sq-other', 100, $invoice->id)['payment']]]]);
        $this->call('POST', '/api/v1/public/webhooks/square', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_X_SQUARE_HMACSHA256_SIGNATURE' => $sign($other)], $other)->assertNoContent();
        $this->assertSame(1, SalesPayment::query()->count());
    }

    public function test_portal_contacts_pay_only_their_own_invoices_with_invoice_rights(): void
    {
        $this->enable();
        $invoice = $this->invoice();
        $payer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id]);
        $site = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id, 'portal_permissions' => [PortalPermissions::PROJECTS]]);
        $outsider = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        Sanctum::actingAs($outsider);
        $this->getJson("/api/v1/portal/documents/{$invoice->id}/payment")->assertNotFound();
        Sanctum::actingAs($site);
        $this->getJson("/api/v1/portal/documents/{$invoice->id}/payment")->assertForbidden();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff]));
        $this->pay("/api/v1/portal/documents/{$invoice->id}/payment")->assertForbidden();

        Sanctum::actingAs($payer);
        $this->getJson("/api/v1/portal/documents/{$invoice->id}/payment")->assertOk()->assertJsonPath('data.enabled', true);
        Http::fake([self::SANDBOX => Http::response($this->completed('sq-portal', 100000, $invoice->id))]);
        $this->pay("/api/v1/portal/documents/{$invoice->id}/payment")->assertOk()->assertJsonPath('data.status', 'paid');
        $this->assertSame(100000, $invoice->fresh()->paid_cents);
    }
}
