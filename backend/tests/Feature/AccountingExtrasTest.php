<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\LedgerEntry;
use App\Models\LedgerLine;
use App\Models\User;
use App\Support\Ledger\CheckWords;
use App\Support\Ledger\LedgerSettings;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Checks, bank reconciliation, budgets and the QuickBooks export. */
class AccountingExtrasTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private CustomerAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        CarbonImmutable::setTestNow('2026-12-04 10:00:00');
        $this->travelTo('2026-12-04 10:00:00');
        $this->account = CustomerAccount::factory()->create(['name' => 'Rivera Homes']);
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_only_people_with_the_accounting_grants_reach_checks_reconciliations_budgets_and_exports(): void
    {
        $plain = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE, Permissions::PURCHASING_MANAGE]]);
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::ACCOUNTING_VIEW]]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id]);
        $this->authenticate($this->admin);
        $bank = $this->bank();
        $budget = $this->postJson('/api/v1/accounting/budgets', ['name' => 'Plan', 'year' => 2026])->assertCreated()->json('data.id');

        foreach ([$plain, $customer] as $user) {
            $this->authenticate($user);
            $this->getJson('/api/v1/accounting/checks')->assertForbidden();
            $this->getJson('/api/v1/accounting/reconciliations')->assertForbidden();
            $this->getJson('/api/v1/accounting/budgets')->assertForbidden();
            $this->get('/api/v1/accounting/export/journal-csv')->assertForbidden();
        }

        $this->authenticate($viewer);
        $this->getJson('/api/v1/accounting/checks')->assertOk()->assertJsonPath('meta.banks.0.next_check_number', 1001);
        $this->getJson('/api/v1/accounting/reconciliations')->assertOk()->assertJsonPath('data.0.id', $bank);
        $this->getJson("/api/v1/accounting/budgets/{$budget}")->assertOk();
        $this->get('/api/v1/accounting/export/accounts-iif')->assertOk();
        $this->postJson('/api/v1/accounting/checks', $this->check($bank, 100))->assertForbidden();
        $this->postJson('/api/v1/accounting/reconciliations', ['account_id' => $bank, 'statement_date' => '2026-12-01', 'statement_balance_cents' => 0])->assertForbidden();
        $this->postJson('/api/v1/accounting/budgets', ['name' => 'Other', 'year' => 2026])->assertForbidden();
        $this->patchJson("/api/v1/accounting/budgets/{$budget}", ['name' => 'Renamed'])->assertForbidden();
        $this->deleteJson("/api/v1/accounting/budgets/{$budget}")->assertForbidden();
    }

    public function test_checks_number_themselves_post_to_the_bank_and_void_without_losing_their_number(): void
    {
        $this->authenticate($this->admin);
        $bank = $this->bank();
        $materials = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Materials', 'type' => 'cost_of_sales'])->json('data.id');
        $rent = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Rent', 'type' => 'expenses'])->json('data.id');

        $first = $this->postJson('/api/v1/accounting/checks', ['ledger_account_id' => $bank, 'check_date' => '2026-12-02', 'payee' => 'Lumber Yard', 'memo' => 'Order 55', 'lines' => [
            ['account_id' => $materials, 'amount_cents' => 120550],
            ['account_id' => $rent, 'amount_cents' => 5000, 'description' => 'Storage'],
        ]])->assertCreated()->assertJsonPath('data.check_number', 1001)->assertJsonPath('data.amount_cents', 125550)
            ->assertJsonPath('data.amount_words', 'One thousand two hundred fifty-five and 50/100')->json('data');
        $entry = LedgerEntry::query()->with('lines')->findOrFail($first['entry_id']);
        $this->assertSame('check', $entry->source_type);
        $this->assertSame('Check 1001', $entry->number);
        $this->assertSame([[$materials, 120550, 0], [$rent, 5000, 0], [$bank, 0, 125550]], $entry->lines->map(fn (LedgerLine $line): array => [$line->ledger_account_id, $line->debit_cents, $line->credit_cents])->all());
        $this->getJson("/api/v1/accounting/entries/{$entry->id}")->assertJsonPath('data.link', ['kind' => 'check', 'id' => $first['id']])->assertJsonPath('data.manual', false);
        $this->getJson('/api/v1/accounting/entries?source=check')->assertOk()->assertJsonPath('meta.total', 1);

        $this->postJson('/api/v1/accounting/checks', $this->check($bank, 100))->assertCreated()->assertJsonPath('data.check_number', 1002);
        $this->postJson('/api/v1/accounting/checks', $this->check($bank, 100) + ['check_number' => 1001])->assertUnprocessable()->assertJsonValidationErrors('check_number');
        $this->postJson('/api/v1/accounting/checks', ['lines' => [['account_id' => $bank, 'amount_cents' => 100]]] + $this->check($bank, 100))->assertUnprocessable()->assertJsonValidationErrors('lines.0.account_id');
        $this->postJson('/api/v1/accounting/checks', $this->check($rent, 100))->assertUnprocessable()->assertJsonValidationErrors('ledger_account_id');
        $this->postJson('/api/v1/accounting/checks', ['lines' => []] + $this->check($bank, 100))->assertUnprocessable()->assertJsonValidationErrors('lines');

        // Changing a check rewrites its entry; voiding takes the entry away and keeps the number.
        $this->putJson("/api/v1/accounting/checks/{$first['id']}", ['payee' => 'Landlord'] + $this->check($bank, 9900, $rent))->assertOk()
            ->assertJsonPath('data.check_number', 1001)->assertJsonPath('data.amount_cents', 9900);
        $this->assertSame(9900, (int) LedgerEntry::query()->findOrFail($first['entry_id'])->lines()->sum('debit_cents'));
        $this->postJson("/api/v1/accounting/checks/{$first['id']}/void")->assertOk()->assertJsonPath('data.status', 'void')->assertJsonPath('data.entry_id', null);
        $this->assertNull(LedgerEntry::query()->find($first['entry_id']));
        $this->postJson("/api/v1/accounting/checks/{$first['id']}/void")->assertConflict();
        $this->putJson("/api/v1/accounting/checks/{$first['id']}", $this->check($bank, 100))->assertConflict();
        $this->postJson('/api/v1/accounting/checks', $this->check($bank, 100))->assertCreated()->assertJsonPath('data.check_number', 1003);
        $this->getJson('/api/v1/accounting/checks?status=void')->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.payee', 'Landlord');

        // A bank account that checks were written from can't be deleted.
        $this->deleteJson("/api/v1/accounting/accounts/{$bank}")->assertConflict();
        $this->assertSame('Zero and 05/100', CheckWords::of(5));
        $this->assertSame('Two million three hundred and 00/100', CheckWords::of(200030000));
    }

    public function test_reconciling_ticks_lines_until_the_statement_matches_and_protects_what_cleared(): void
    {
        $this->authenticate($this->admin);
        $bank = $this->bank();
        $owner = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Owner investment', 'type' => 'equity'])->json('data.id');
        $deposit = $this->postJson('/api/v1/accounting/entries', $this->journal($bank, $owner, 100000, '2026-11-01'))->assertCreated()->json('data');
        $check = $this->postJson('/api/v1/accounting/checks', ['check_date' => '2026-11-02'] + $this->check($bank, 25000))->assertCreated()->json('data');
        $later = $this->postJson('/api/v1/accounting/entries', $this->journal($bank, $owner, 5000, '2026-11-20'))->assertCreated()->json('data');

        $this->postJson('/api/v1/accounting/reconciliations', ['account_id' => $owner, 'statement_date' => '2026-11-05', 'statement_balance_cents' => 75000])->assertUnprocessable()->assertJsonValidationErrors('account_id');
        $first = $this->postJson('/api/v1/accounting/reconciliations', ['account_id' => $bank, 'statement_date' => '2026-11-05', 'statement_balance_cents' => 75000])
            ->assertCreated()->assertJsonPath('data.opening_balance_cents', 0)->assertJsonCount(2, 'data.lines')
            ->assertJsonPath('data.difference_cents', 75000)->json('data');
        $this->postJson('/api/v1/accounting/reconciliations', ['account_id' => $bank, 'statement_date' => '2026-11-30', 'statement_balance_cents' => 1])->assertConflict();
        $this->assertSame([100000, -25000], array_column($first['lines'], 'amount_cents'));

        $this->postJson("/api/v1/accounting/reconciliations/{$first['id']}/finish")->assertUnprocessable()->assertJsonValidationErrors('cleared');
        // Lines from another account or after the statement date are ignored.
        $otherLine = LedgerLine::query()->where('ledger_entry_id', $later['id'])->where('ledger_account_id', $bank)->value('id');
        $this->patchJson("/api/v1/accounting/reconciliations/{$first['id']}", ['cleared' => [...array_column($first['lines'], 'id'), $otherLine]])->assertOk()
            ->assertJsonPath('data.cleared_balance_cents', 75000)->assertJsonPath('data.difference_cents', 0);
        $this->assertNull(LedgerLine::query()->find($otherLine)->reconciliation_id);
        $this->postJson("/api/v1/accounting/reconciliations/{$first['id']}/finish")->assertOk()->assertJsonPath('data.status', 'finished');
        $this->patchJson("/api/v1/accounting/reconciliations/{$first['id']}", ['cleared' => []])->assertConflict();

        // What cleared can't be changed or removed until the reconciliation is undone.
        $this->putJson("/api/v1/accounting/entries/{$deposit['id']}", $this->journal($bank, $owner, 1, '2026-11-01'))->assertConflict();
        $this->deleteJson("/api/v1/accounting/entries/{$deposit['id']}")->assertConflict();
        $this->postJson("/api/v1/accounting/checks/{$check['id']}/void")->assertConflict();
        $this->getJson("/api/v1/accounting/entries/{$deposit['id']}")->assertJsonPath('data.lines.0.reconciled', true);

        // The next statement starts where the last one ended and only lists what hasn't cleared.
        $this->postJson('/api/v1/accounting/reconciliations', ['account_id' => $bank, 'statement_date' => '2026-11-05', 'statement_balance_cents' => 80000])->assertUnprocessable()->assertJsonValidationErrors('statement_date');
        $second = $this->postJson('/api/v1/accounting/reconciliations', ['account_id' => $bank, 'statement_date' => '2026-11-30', 'statement_balance_cents' => 80000])
            ->assertCreated()->assertJsonPath('data.opening_balance_cents', 75000)->assertJsonCount(1, 'data.lines')->json('data');
        $this->patchJson("/api/v1/accounting/reconciliations/{$second['id']}", ['cleared' => [$second['lines'][0]['id']]])->assertOk()->assertJsonPath('data.difference_cents', 0);
        $this->postJson("/api/v1/accounting/reconciliations/{$second['id']}/finish")->assertOk();
        $this->getJson('/api/v1/accounting/reconciliations')->assertOk()->assertJsonPath('data.0.last_reconciled.statement_date', '2026-11-30');

        // Undo goes newest first, and the lines become uncleared again.
        $this->deleteJson("/api/v1/accounting/reconciliations/{$first['id']}")->assertConflict();
        $this->deleteJson("/api/v1/accounting/reconciliations/{$second['id']}")->assertNoContent();
        $this->assertNull(LedgerLine::query()->find($otherLine)->reconciliation_id);
        $this->deleteJson("/api/v1/accounting/reconciliations/{$first['id']}")->assertNoContent();
        $this->deleteJson("/api/v1/accounting/entries/{$deposit['id']}")->assertNoContent();
    }

    public function test_posting_everything_again_keeps_reconciled_lines_cleared(): void
    {
        $this->authenticate($this->admin);
        $cash = LedgerSettings::system('cash');
        $expense = $this->postJson('/api/v1/expenses', ['category' => 'materials', 'title' => 'Nails', 'amount_cents' => 2500, 'spent_on' => '2026-11-10'])->assertCreated()->json('data.id');
        $reconciliation = $this->postJson('/api/v1/accounting/reconciliations', ['account_id' => $cash, 'statement_date' => '2026-11-30', 'statement_balance_cents' => -2500])->assertCreated()->json('data');
        $this->patchJson("/api/v1/accounting/reconciliations/{$reconciliation['id']}", ['cleared' => array_column($reconciliation['lines'], 'id')])->assertOk()->assertJsonPath('data.difference_cents', 0);
        $this->postJson("/api/v1/accounting/reconciliations/{$reconciliation['id']}/finish")->assertOk();

        $this->postJson('/api/v1/accounting/rebuild')->assertOk();
        $this->getJson("/api/v1/accounting/reconciliations/{$reconciliation['id']}")->assertOk()->assertJsonPath('data.changed', false)->assertJsonPath('data.lines.0.cleared', true);

        // Saving the record again with the same amount keeps the mark; a new amount shows the change.
        $this->patchJson("/api/v1/expenses/{$expense}", ['category' => 'materials', 'title' => 'Nails and screws', 'amount_cents' => 2500, 'spent_on' => '2026-11-10'])->assertOk();
        $this->getJson("/api/v1/accounting/reconciliations/{$reconciliation['id']}")->assertJsonPath('data.changed', false);
        $this->patchJson("/api/v1/expenses/{$expense}", ['category' => 'materials', 'title' => 'Nails and screws', 'amount_cents' => 3000, 'spent_on' => '2026-11-10'])->assertOk();
        $this->getJson("/api/v1/accounting/reconciliations/{$reconciliation['id']}")->assertJsonPath('data.changed', true);
    }

    public function test_budgets_plan_each_month_and_show_what_actually_happened(): void
    {
        $this->authenticate($this->admin);
        $rent = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Rent', 'type' => 'expenses'])->json('data.id');
        $bank = $this->bank();
        $this->postJson('/api/v1/accounting/entries', $this->journal($rent, $bank, 150000, '2025-03-01'))->assertCreated();
        $this->postJson('/api/v1/accounting/entries', $this->journal($rent, $bank, 160000, '2026-02-01'))->assertCreated();

        $copied = $this->postJson('/api/v1/accounting/budgets', ['name' => 'Plan', 'year' => 2026, 'fill' => 'last_year'])->assertCreated()
            ->assertJsonPath('data.year_start', '2026-01-01')->assertJsonPath('data.year_end', '2026-12-31')->json('data.id');
        $this->postJson('/api/v1/accounting/budgets', ['name' => 'Plan', 'year' => 2026])->assertUnprocessable()->assertJsonValidationErrors('name');
        $rows = collect($this->getJson("/api/v1/accounting/budgets/{$copied}")->assertOk()->assertJsonPath('data.months.0', '2026-01')->json('data.rows'))->keyBy('id');
        $this->assertSame(150000, $rows[$rent]['amounts'][2], 'Last year\'s March');
        $this->assertSame(160000, $rows[$rent]['actuals'][1], 'This year\'s February');
        $this->assertSame(160000, $rows[$rent]['actual_cents']);
        $this->assertFalse($rows->has($bank), 'Only income and expense accounts are budgeted.');

        $months = array_fill(0, 12, 100000);
        $this->patchJson("/api/v1/accounting/budgets/{$copied}", ['name' => 'Plan B', 'amounts' => [$rent => $months]])->assertOk()->assertJsonPath('data.name', 'Plan B');
        $this->getJson("/api/v1/accounting/budgets/{$copied}")->assertJsonFragment(['budget_cents' => 1200000]);
        $this->getJson('/api/v1/accounting/budgets')->assertJsonPath('data.0.expense_cents', 1200000);
        $this->patchJson("/api/v1/accounting/budgets/{$copied}", ['amounts' => [$bank => $months]])->assertUnprocessable()->assertJsonValidationErrors('amounts');
        $this->patchJson("/api/v1/accounting/budgets/{$copied}", ['amounts' => [$rent => [1, 2]]])->assertUnprocessable();
        $this->patchJson("/api/v1/accounting/budgets/{$copied}", ['amounts' => [$rent => array_fill(0, 12, 0)]])->assertOk();
        $this->getJson('/api/v1/accounting/budgets')->assertJsonPath('data.0.expense_cents', 0);
        $this->deleteJson("/api/v1/accounting/budgets/{$copied}")->assertNoContent();
        $this->getJson("/api/v1/accounting/budgets/{$copied}")->assertNotFound();
    }

    public function test_quickbooks_exports_list_accounts_and_balanced_journal_lines(): void
    {
        $this->authenticate($this->admin);
        $bank = $this->bank();
        $vehicles = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Vehicles', 'number' => '1500', 'type' => 'fixed_assets'])->json('data.id');
        $this->postJson('/api/v1/accounting/accounts', ['name' => '@Risky', 'type' => 'expenses'])->assertCreated();
        $truck = $this->postJson('/api/v1/accounting/accounts', ['name' => '=Truck: Ford', 'type' => 'fixed_assets', 'parent_id' => $vehicles])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/accounting/entries', $this->journal($truck, $bank, 1234567, '2026-11-15') + ['memo' => 'Bought, "used"'])->assertCreated();
        $this->postJson('/api/v1/accounting/entries', $this->journal($truck, $bank, 100, '2025-01-15'))->assertCreated();

        $accounts = $this->get('/api/v1/accounting/export/accounts-iif')->assertOk()->assertHeader('Content-Disposition', 'attachment; filename="chart-of-accounts.iif"')->getContent();
        $this->assertStringContainsString("!ACCNT\tNAME\tACCNTTYPE", $accounts);
        $this->assertStringContainsString("ACCNT\tVehicles\tFIXASSET\t1500", $accounts);
        $this->assertStringContainsString("ACCNT\tVehicles:=Truck- Ford\tFIXASSET", $accounts);
        $this->assertStringContainsString("ACCNT\t'@Risky\tEXP", $accounts, 'A name a spreadsheet would run is quoted.');
        $this->assertLessThan(strpos($accounts, 'Vehicles:'), strpos($accounts, "ACCNT\tVehicles\t"), 'Main accounts come first.');

        $csv = $this->get('/api/v1/accounting/export/journal-csv?from=2026-01-01&to=2026-12-31')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=utf-8')->getContent();
        $rows = array_map('str_getcsv', array_filter(explode("\r\n", $csv)));
        $this->assertSame(['Journal No', 'Journal Date', 'Account Name', 'Debits', 'Credits', 'Description', 'Name', 'Memo'], $rows[0]);
        $this->assertCount(3, $rows, 'Only the entry in range.');
        $this->assertSame(['JE-00001', '11/15/2026', 'Vehicles:=Truck- Ford', '12345.67', ''], array_slice($rows[1], 0, 5));
        $this->assertSame(['JE-00001', '11/15/2026', 'Checking', '', '12345.67'], array_slice($rows[2], 0, 5));
        $this->assertSame('Bought, "used"', $rows[1][7]);

        $iif = $this->get('/api/v1/accounting/export/journal-iif?from=2026-01-01&to=2026-12-31')->assertOk()->getContent();
        $this->assertStringContainsString("TRNS\tGENERAL JOURNAL\t11/15/2026\tVehicles:=Truck- Ford\t\t12345.67\tJE-00001", $iif);
        $this->assertStringContainsString("SPL\tGENERAL JOURNAL\t11/15/2026\tChecking\t\t-12345.67\tJE-00001", $iif);
        $this->assertSame(1, substr_count($iif, "\r\nENDTRNS\r\n"));

        $this->getJson('/api/v1/accounting/export/journal-csv?from=2026-12-31&to=2026-01-01')->assertUnprocessable()->assertJsonValidationErrors('from');
        $this->get('/api/v1/accounting/export/ledger-xls')->assertNotFound();
    }

    private function bank(): int
    {
        return $this->postJson('/api/v1/accounting/accounts', ['name' => 'Checking', 'type' => 'bank'])->assertCreated()->json('data.id');
    }

    /** @return array<string, mixed> */
    private function check(int $bank, int $cents, ?int $account = null): array
    {
        $account ??= LedgerSettings::system('uncategorised_expense');

        return ['ledger_account_id' => $bank, 'check_date' => '2026-12-03', 'payee' => 'Supplier', 'lines' => [['account_id' => $account, 'amount_cents' => $cents]]];
    }

    /** @return array<string, mixed> */
    private function journal(int $debit, int $credit, int $cents, string $date): array
    {
        return ['entry_date' => $date, 'lines' => [
            ['account_id' => $debit, 'debit_cents' => $cents, 'credit_cents' => 0],
            ['account_id' => $credit, 'debit_cents' => 0, 'credit_cents' => $cents],
        ]];
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
