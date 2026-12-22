<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\BusinessDay;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** The business works on New York time while the server clock is UTC, so evenings must not count as the next day. */
class BusinessDayTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // 10 PM on Dec 31 in New York; already Jan 1 in UTC.
        $this->travelTo(CarbonImmutable::parse('2027-01-01 03:00:00', 'UTC'));
    }

    private function invoice(CustomerAccount $account, array $extra = []): int
    {
        $id = $this->postJson('/api/v1/sales/documents', ['title' => 'Roof', 'customer_account_id' => $account->id, 'kind' => 'invoice',
            'items' => [['description' => 'Shingles', 'quantity' => 1, 'unit_cents' => 100000]], ...$extra])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

        return $id;
    }

    public function test_today_is_the_new_york_date(): void
    {
        $this->assertSame('2026-12-31', BusinessDay::date());
        $this->assertTrue(BusinessDay::today()->equalTo(CarbonImmutable::parse('2026-12-31 00:00:00', 'UTC')));
        $this->assertFalse(BusinessDay::hasPassed(CarbonImmutable::parse('2026-12-31')));
        $this->assertTrue(BusinessDay::hasPassed(CarbonImmutable::parse('2026-12-30')));
        $this->assertFalse(BusinessDay::hasPassed(null));
    }

    public function test_an_evening_invoice_is_dated_today_and_is_not_late_on_its_due_date(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $account = CustomerAccount::factory()->create();
        $today = SalesDocument::query()->findOrFail($this->invoice($account, ['issue_date' => '2026-12-01', 'due_date' => '2026-12-31']));
        $late = SalesDocument::query()->findOrFail($this->invoice($account, ['issue_date' => '2026-12-01', 'due_date' => '2026-12-30']));
        $undated = SalesDocument::query()->findOrFail($this->invoice($account));

        $this->assertSame('2026-12-31', $undated->issue_date->toDateString());
        $this->assertSame('unpaid', $today->paymentStatus());
        $this->assertSame('overdue', $late->paymentStatus());

        // The dashboard, the sales list and the yearly report agree.
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.unpaid_invoices.overdue_count', 1)->assertJsonPath('data.unpaid_invoices.overdue_cents', 100000);
        $this->getJson('/api/v1/sales/documents?payment=overdue')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $late->id);
        $this->getJson('/api/v1/finance/summary')->assertOk()->assertJsonPath('data.year', 2026)->assertJsonPath('data.totals.overdue_cents', 100000);
    }

    public function test_an_offer_stays_open_through_its_last_evening(): void
    {
        $offer = new Agreement;
        $offer->forceFill(['valid_until' => '2026-12-31', 'kind' => 'proposal', 'status' => 'sent']);
        $this->assertFalse($offer->isExpired());
        $offer->forceFill(['valid_until' => '2026-12-30']);
        $this->assertTrue($offer->isExpired());
    }
}
