<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\LedgerAccount;
use App\Models\User;
use App\Support\Ledger\TableReports;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** The reports that are tables (App\Support\Ledger\TableReports) and what an expense was paid with. */
class AccountingReportsTest extends TestCase
{
    use RefreshDatabase;

    private CustomerAccount $account;

    private LedgerAccount $card;

    private LedgerAccount $bank;

    protected function setUp(): void
    {
        parent::setUp();
        CarbonImmutable::setTestNow('2026-12-04 10:00:00');
        $this->travelTo('2026-12-04 10:00:00');
        $this->account = CustomerAccount::factory()->create(['name' => 'Harbor LLC']);
        $this->card = LedgerAccount::query()->create(['name' => 'Company Visa', 'number' => '2100', 'type' => 'credit_card', 'active' => true]);
        $this->bank = LedgerAccount::query()->create(['name' => 'Checking', 'type' => 'bank', 'active' => true]);
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
    }

    private function expense(array $values): int
    {
        return $this->postJson('/api/v1/expenses', $values + ['category' => 'materials', 'title' => 'Shingles', 'vendor' => 'Home Depot', 'amount_cents' => 20000, 'spent_on' => '2026-12-02'])->assertCreated()->json('data.id');
    }

    private function invoice(array $values = []): int
    {
        $id = $this->postJson('/api/v1/sales/documents', $values + ['kind' => 'invoice', 'title' => 'Roof', 'customer_account_id' => $this->account->id, 'issue_date' => '2026-10-01', 'due_date' => '2026-10-15',
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 100000]]])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

        return $id;
    }

    /** @return array<string, mixed> */
    private function report(string $name, string $query = 'from=2026-12-01&to=2026-12-31'): array
    {
        return $this->getJson("/api/v1/accounting/reports/{$name}?{$query}")->assertOk()->assertJsonPath('data.report', $name)->json('data');
    }

    public function test_the_card_report_shows_charges_payments_and_what_is_owed(): void
    {
        $this->expense(['spent_on' => '2026-11-20', 'amount_cents' => 5000, 'paid_from_account_id' => $this->card->id]);
        $this->expense(['paid_from_account_id' => $this->card->id]);
        $this->expense(['vendor' => 'home depot', 'category' => 'vehicle', 'title' => 'Fuel', 'amount_cents' => 3000, 'paid_from_account_id' => $this->card->id]);
        $this->expense(['title' => 'Cash lunch', 'amount_cents' => 900]);
        $this->postJson('/api/v1/accounting/entries', ['entry_date' => '2026-12-03', 'memo' => 'Card payment', 'lines' => [
            ['account_id' => $this->card->id, 'debit_cents' => 10000, 'credit_cents' => 0], ['account_id' => $this->bank->id, 'debit_cents' => 0, 'credit_cents' => 10000]]])->assertCreated();

        $data = $this->report('credit-cards');
        $this->assertSame('Company cards', $data['tables'][0]['title']);
        $this->assertSame(['opening' => 5000, 'charges' => 23000, 'payments' => 10000, 'closing' => 18000], array_intersect_key($data['tables'][0]['rows'][0], array_flip(['opening', 'charges', 'payments', 'closing'])));
        // Both spellings of the shop are one vendor, and the payment isn't a charge.
        $this->assertSame([['vendor' => 'Home Depot', 'count' => 2, 'amount' => 23000]], $data['tables'][2]['rows']);
        $this->assertSame(23000, $data['tables'][1]['total']['amount']);
        $this->assertSame([25000, 28000, 18000], array_column($data['tables'][3]['rows'], 'balance'));
        $this->assertSame('2100 · Company Visa', $data['tables'][3]['title']);
        // The balance is the one in the general ledger.
        $this->getJson("/api/v1/accounting/reports/general-ledger?from=2026-12-01&to=2026-12-31&account={$this->card->id}")->assertJsonPath('data.accounts.0.closing_cents', 18000);
        $this->assertSame([], $this->report('credit-cards', 'from=2026-12-01&to=2026-12-31&account='.$this->bank->id)['tables'][0]['rows']);
    }

    public function test_an_expense_keeps_what_it_was_paid_with(): void
    {
        $id = $this->expense(['paid_from_account_id' => $this->card->id]);
        $this->getJson("/api/v1/expenses/{$id}")->assertJsonPath('data.paid_from.name', 'Company Visa');
        $this->getJson("/api/v1/expenses?paid_with={$this->card->id}")->assertJsonCount(1, 'data')->assertJsonPath('meta.total_cents', 20000);
        $this->getJson("/api/v1/expenses?paid_with={$this->bank->id}")->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/finance/options')->assertOk()->assertJsonPath('data.accounts.0.name', 'Company Visa');
        $income = LedgerAccount::query()->create(['name' => 'Other sales', 'type' => 'income', 'active' => true]);
        $values = ['category' => 'materials', 'title' => 'Shingles', 'amount_cents' => 20000, 'spent_on' => '2026-12-02'];
        $this->patchJson("/api/v1/expenses/{$id}", $values + ['paid_from_account_id' => $income->id])->assertUnprocessable()->assertJsonValidationErrors('paid_from_account_id');
        // A closed card stays on what it paid, but can't pay for something new. Leaving the field out keeps it.
        $this->card->update(['active' => false]);
        $this->patchJson("/api/v1/expenses/{$id}", $values + ['paid_from_account_id' => $this->card->id])->assertOk();
        $this->patchJson("/api/v1/expenses/{$id}", $values)->assertOk()->assertJsonPath('data.paid_from.id', $this->card->id);
        $this->postJson('/api/v1/expenses', $values + ['paid_from_account_id' => $this->card->id])->assertUnprocessable();
        $this->patchJson("/api/v1/expenses/{$id}", $values + ['paid_from_account_id' => null])->assertOk()->assertJsonPath('data.paid_from', null);
    }

    public function test_who_owes_us_and_whom_we_owe_by_age(): void
    {
        $late = $this->invoice();
        $this->invoice(['issue_date' => '2026-12-01', 'due_date' => '2026-12-30']);
        $this->postJson("/api/v1/sales/documents/{$late}/payments", ['amount_cents' => 40000, 'paid_on' => '2026-12-02', 'method' => 'cash'])->assertCreated();
        $row = $this->report('receivables-ageing', 'to=2026-12-04')['tables'][0]['rows'][0];
        $this->assertSame(['Harbor LLC', 100000, 0, 60000, 160000], [$row['name'], $row['current'], $row['days_30'], $row['days_60'], $row['total']]);
        // On an earlier day the payment hadn't arrived and the second invoice didn't exist.
        $row = $this->report('receivables-ageing', 'to=2026-11-10')['tables'][0]['rows'][0];
        $this->assertSame([0, 100000, 100000], [$row['current'], $row['days_30'], $row['total']]);

        $vendor = $this->postJson('/api/v1/vendors', ['name' => 'Gulf Supply', 'type' => 'supplier'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/vendor-bills', ['vendor_id' => $vendor, 'title' => 'Shingles', 'number' => 'B-1', 'amount_cents' => 7000, 'billed_on' => '2026-08-01', 'due_on' => '2026-08-15'])->assertCreated();
        $row = $this->report('payables-ageing', 'to=2026-12-04')['tables'][0]['rows'][0];
        $this->assertSame(['Gulf Supply', 7000, 7000], [$row['name'], $row['older'], $row['total']]);
    }

    public function test_monthly_sales_tax_vendor_customer_and_money_reports_add_up(): void
    {
        $invoice = $this->invoice(['tax_basis_points' => 700]);
        $this->postJson("/api/v1/sales/documents/{$invoice}/payments", ['amount_cents' => 50000, 'paid_on' => '2026-12-02', 'method' => 'cash'])->assertCreated();
        $this->expense([]);
        $this->expense(['vendor' => null, 'amount_cents' => 100, 'spent_on' => '2026-11-01']);
        $year = 'from=2026-10-01&to=2026-12-31&basis=accrual';

        $months = collect($this->report('monthly-profit-and-loss', $year)['tables'])->last()['total'];
        $this->assertSame([100000, -100, -20000, 79900], [$months['2026-10'], $months['2026-11'], $months['2026-12'], $months['total']]);
        $this->assertSame($this->report('profit-and-loss', $year)['net_income_cents'], $months['total']);
        $this->getJson('/api/v1/accounting/reports/monthly-profit-and-loss?from=2025-01-01&to=2026-12-31')->assertUnprocessable()->assertJsonValidationErrors('from');

        $this->assertSame([['Home Depot', 20000], ['No vendor', 100]], array_map(fn (array $row): array => [$row['vendor'], $row['amount']], $this->report('expenses-by-vendor', $year)['tables'][0]['rows']));
        $row = $this->report('sales-by-customer', $year)['tables'][0]['rows'][0];
        $this->assertSame([1, 107000, 0, 50000], [$row['count'], $row['invoiced'], $row['credited'], $row['received']]);
        $tax = $this->report('sales-tax', $year)['tables'];
        $this->assertSame(['7%', 7000], [$tax[0]['rows'][0]['rate'], $tax[0]['total']['amount']]);
        $this->assertSame(100000, $tax[1]['total']['before']);
        $total = $this->report('money-in-and-out', $year)['tables'][0]['total'];
        $this->assertSame([0, 50000, 20100, 29900], [$total['opening'], $total['in'], $total['out'], $total['closing']]);
    }

    public function test_the_files_open_in_a_spreadsheet_and_only_for_people_with_the_books(): void
    {
        $this->expense(['vendor' => '=HYPERLINK("https://evil.example")', 'paid_from_account_id' => $this->card->id]);
        $csv = $this->get('/api/v1/accounting/reports/expenses-by-vendor/csv?from=2026-12-01&to=2026-12-31')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8')->getContent();
        $this->assertStringContainsString('200.00', $csv);
        $this->assertStringContainsString("'=HYPERLINK", $csv);
        foreach (TableReports::names() as $name) {
            $this->get("/api/v1/accounting/reports/{$name}/csv")->assertOk();
        }
        $this->get('/api/v1/accounting/reports/profit-and-loss/csv')->assertNotFound();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));
        foreach (TableReports::names() as $name) {
            $this->getJson("/api/v1/accounting/reports/{$name}")->assertForbidden();
            $this->getJson("/api/v1/accounting/reports/{$name}/csv")->assertForbidden();
        }
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::ACCOUNTING_VIEW]]));
        $this->getJson('/api/v1/accounting/reports/credit-cards')->assertOk();
    }
}
