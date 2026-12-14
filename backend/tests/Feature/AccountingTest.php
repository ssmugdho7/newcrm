<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\LedgerEntry;
use App\Models\User;
use App\Support\Ledger\LedgerSettings;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AccountingTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private CustomerAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        CarbonImmutable::setTestNow('2026-12-04 10:00:00');
        $this->travelTo('2026-12-04 10:00:00');
        $this->account = CustomerAccount::factory()->create();
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_only_people_with_the_accounting_grants_reach_the_books(): void
    {
        $plain = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::ACCOUNTING_VIEW]]);
        $keeper = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::ACCOUNTING_MANAGE]]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id]);

        foreach ([$plain, $customer] as $user) {
            $this->authenticate($user);
            $this->getJson('/api/v1/accounting/accounts')->assertForbidden();
            $this->getJson('/api/v1/accounting/reports/profit-and-loss')->assertForbidden();
            $this->getJson('/api/v1/accounting/entries')->assertForbidden();
        }

        $this->authenticate($viewer);
        $this->getJson('/api/v1/accounting/accounts')->assertOk()->assertJsonFragment(['name' => 'Accounts receivable', 'built_in' => true]);
        $this->getJson('/api/v1/accounting/reports/balance-sheet')->assertOk();
        $this->getJson('/api/v1/accounting/settings')->assertOk();
        $this->postJson('/api/v1/accounting/accounts', ['name' => 'Truck', 'type' => 'fixed_assets'])->assertForbidden();
        $this->postJson('/api/v1/accounting/entries', $this->journal(1, 2, 100))->assertForbidden();
        $this->putJson('/api/v1/accounting/settings', [])->assertForbidden();
        $this->postJson('/api/v1/accounting/rebuild')->assertForbidden();

        $this->authenticate($keeper);
        $this->postJson('/api/v1/accounting/accounts', ['name' => 'Truck', 'number' => '1500', 'type' => 'fixed_assets', 'detail_type' => 'Vehicles'])->assertCreated()->assertJsonPath('data.group', 'asset');
    }

    public function test_invoices_credit_notes_payments_and_expenses_post_balanced_entries(): void
    {
        $this->authenticate($this->admin);
        $invoice = $this->postJson('/api/v1/sales/documents', $this->invoice(['discount_cents' => 10000, 'tax_basis_points' => 1000]))->assertCreated()->json('data.id');
        $this->assertSame(0, LedgerEntry::query()->count(), 'Drafts do not post.');
        $this->postJson("/api/v1/sales/documents/{$invoice}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

        // 100,000 subtotal, 10,000 discount, 9,000 tax: 99,000 total.
        $entry = $this->entryFor('invoice', $invoice);
        $this->assertSame(['receivable' => 99000, 'discounts' => 10000, 'sales' => -100000, 'sales_tax' => -9000], $this->lines($entry));
        $this->assertSame('2026-12-01', $entry->entry_date->toDateString());
        $this->assertSame($this->account->id, $entry->customer_account_id);

        $payment = $this->postJson("/api/v1/sales/documents/{$invoice}/payments", ['amount_cents' => 40000, 'paid_on' => '2026-12-03', 'method' => 'check'])->assertCreated()->json('data.id');
        $this->assertSame(['cash' => 40000, 'receivable' => -40000], $this->lines($this->entryFor('payment', $payment)));

        $credit = $this->postJson('/api/v1/sales/documents', ['kind' => 'credit_note', 'customer_account_id' => $this->account->id, 'title' => 'Refund', 'issue_date' => '2026-12-02', 'items' => [['description' => 'Credit', 'quantity' => 1, 'unit_cents' => 5000]]])->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$credit}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $this->assertSame(['receivable' => -5000, 'sales' => 5000], $this->lines($this->entryFor('credit_note', $credit)));
        // Using the credit on the invoice moves nothing between accounts.
        $applied = $this->postJson("/api/v1/sales/documents/{$credit}/apply-credit", ['invoice_id' => $invoice, 'amount_cents' => 5000])->assertCreated()->json('data.id');
        $this->assertNull($this->entryFor('payment', $applied));

        $expense = $this->postJson('/api/v1/expenses', ['category' => 'materials', 'title' => 'Lumber', 'vendor' => 'Yard', 'amount_cents' => 25000, 'spent_on' => '2026-12-02'])->assertCreated()->json('data.id');
        $this->assertSame(['uncategorised_expense' => 25000, 'cash' => -25000], $this->lines($this->entryFor('expense', $expense)));
        $this->patchJson("/api/v1/expenses/{$expense}", ['category' => 'materials', 'title' => 'Lumber', 'amount_cents' => 30000, 'spent_on' => '2026-12-02'])->assertOk();
        $this->assertSame(['uncategorised_expense' => 30000, 'cash' => -30000], $this->lines($this->entryFor('expense', $expense)));

        // Trash removes the entry; the payment's entry goes with its invoice.
        $this->deleteJson("/api/v1/expenses/{$expense}")->assertNoContent();
        $this->assertNull($this->entryFor('expense', $expense));
        $this->deleteJson("/api/v1/sales/payments/{$payment}")->assertNoContent();
        $this->assertNull($this->entryFor('payment', $payment));

        // The journal lists automatic entries with a link to their record, and they can't be edited there.
        $this->getJson('/api/v1/accounting/entries?source=invoice')->assertOk()->assertJsonPath('data.0.link', ['kind' => 'sales', 'id' => $invoice])->assertJsonPath('data.0.manual', false);
        $this->putJson('/api/v1/accounting/entries/'.$this->entryFor('invoice', $invoice)->id, $this->journal(1, 2, 100))->assertConflict();
        $this->deleteJson('/api/v1/accounting/entries/'.$this->entryFor('invoice', $invoice)->id)->assertConflict();
    }

    public function test_journal_entries_and_transfers_must_balance_and_use_active_accounts(): void
    {
        $this->authenticate($this->admin);
        // Automatic entries don't use up journal numbers.
        $this->publishedInvoice();
        $cash = LedgerSettings::system('cash');
        $bank = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Checking', 'type' => 'bank'])->json('data.id');
        $loan = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Truck loan', 'type' => 'non_current_liabilities'])->json('data.id');

        $this->postJson('/api/v1/accounting/entries', ['entry_date' => '2026-12-01', 'lines' => [
            ['account_id' => $bank, 'debit_cents' => 500000, 'credit_cents' => 0],
            ['account_id' => $loan, 'debit_cents' => 0, 'credit_cents' => 400000],
        ]])->assertUnprocessable()->assertJsonValidationErrors('lines');
        $this->postJson('/api/v1/accounting/entries', ['entry_date' => '2026-12-01', 'lines' => [
            ['account_id' => $bank, 'debit_cents' => 100, 'credit_cents' => 100],
            ['account_id' => $loan, 'debit_cents' => 0, 'credit_cents' => 0],
        ]])->assertUnprocessable()->assertJsonValidationErrors('lines.0.debit_cents');

        $id = $this->postJson('/api/v1/accounting/entries', $this->journal($bank, $loan, 500000) + ['memo' => 'Truck loan received'])
            ->assertCreated()->assertJsonPath('data.number', 'JE-00001')->assertJsonPath('data.total_cents', 500000)->json('data.id');
        $this->putJson("/api/v1/accounting/entries/{$id}", $this->journal($bank, $loan, 450000))->assertOk()->assertJsonPath('data.total_cents', 450000)->assertJsonPath('data.number', 'JE-00001');

        $transfer = $this->postJson('/api/v1/accounting/entries', ['kind' => 'transfer', 'entry_date' => '2026-12-02', 'from_account_id' => $bank, 'to_account_id' => $cash, 'amount_cents' => 20000])
            ->assertCreated()->assertJsonPath('data.source_type', 'transfer')->assertJsonPath('data.number', 'TR-00001')->assertJsonPath('data.lines.0.account.id', $cash)->assertJsonPath('data.lines.0.debit_cents', 20000)->json('data.id');
        $this->postJson('/api/v1/accounting/entries', ['kind' => 'transfer', 'entry_date' => '2026-12-02', 'from_account_id' => $bank, 'to_account_id' => $bank, 'amount_cents' => 1])->assertUnprocessable()->assertJsonValidationErrors('to_account_id');

        // Inactive accounts can't take new lines; accounts with entries can't be deleted.
        $this->patchJson("/api/v1/accounting/accounts/{$loan}", ['active' => false])->assertOk();
        $this->postJson('/api/v1/accounting/entries', $this->journal($bank, $loan, 1))->assertUnprocessable()->assertJsonValidationErrors('lines.1.account_id');
        $this->deleteJson("/api/v1/accounting/accounts/{$loan}")->assertConflict();
        $this->deleteJson("/api/v1/accounting/accounts/{$cash}")->assertConflict();
        $this->patchJson("/api/v1/accounting/accounts/{$cash}", ['type' => 'bank'])->assertUnprocessable()->assertJsonValidationErrors('type');
        $this->patchJson("/api/v1/accounting/accounts/{$cash}", ['active' => false])->assertUnprocessable()->assertJsonValidationErrors('active');

        $this->deleteJson("/api/v1/accounting/entries/{$transfer}")->assertNoContent();
        $this->deleteJson("/api/v1/accounting/entries/{$id}")->assertNoContent();
        $this->deleteJson("/api/v1/accounting/accounts/{$loan}")->assertNoContent();
    }

    public function test_reports_balance_and_cash_basis_counts_what_was_received(): void
    {
        $this->authenticate($this->admin);
        $invoice = $this->publishedInvoice(['tax_basis_points' => 1000]);
        $this->postJson("/api/v1/sales/documents/{$invoice}/payments", ['amount_cents' => 55000, 'paid_on' => '2026-12-03', 'method' => 'cash'])->assertCreated();
        $this->postJson('/api/v1/expenses', ['category' => 'labor', 'title' => 'Crew', 'amount_cents' => 30000, 'spent_on' => '2026-12-02'])->assertCreated();
        $range = '?from=2026-01-01&to=2026-12-31';

        $this->getJson('/api/v1/accounting/reports/profit-and-loss'.$range.'&basis=accrual')->assertOk()
            ->assertJsonPath('data.sections.0.total_cents', 100000)
            ->assertJsonPath('data.sections.2.total_cents', 30000)
            ->assertJsonPath('data.net_income_cents', 70000);
        $this->getJson('/api/v1/accounting/reports/profit-and-loss'.$range.'&basis=cash')->assertOk()
            ->assertJsonPath('data.sections.0.total_cents', 55000)
            ->assertJsonPath('data.net_income_cents', 25000);

        foreach (['accrual', 'cash'] as $basis) {
            $sheet = $this->getJson("/api/v1/accounting/reports/balance-sheet?to=2026-12-31&basis={$basis}")->assertOk()->json('data');
            $this->assertSame($sheet['total_assets_cents'], $sheet['total_liabilities_cents'] + $sheet['total_equity_cents'], "{$basis} balance sheet balances");
            $trial = $this->getJson("/api/v1/accounting/reports/trial-balance?to=2026-12-31&basis={$basis}")->assertOk()->json('data');
            $this->assertSame($trial['total_debit_cents'], $trial['total_credit_cents']);
        }
        // Accrual: 110,000 billed, 55,000 received, 30,000 spent. Cash 25,000 + receivable 55,000 = 80,000; tax owed 10,000.
        $sheet = $this->getJson('/api/v1/accounting/reports/balance-sheet?to=2026-12-31&basis=accrual')->json('data');
        $this->assertSame(80000, $sheet['total_assets_cents']);
        $this->assertSame(10000, $sheet['total_liabilities_cents']);
        // Entries dated on the last day of the range count.
        $this->getJson('/api/v1/accounting/reports/balance-sheet?to=2026-12-03&basis=accrual')->assertJsonPath('data.total_assets_cents', 80000);
        $this->getJson('/api/v1/accounting/entries?from=2026-12-03&to=2026-12-03')->assertJsonCount(1, 'data');

        $receivable = LedgerSettings::system('receivable');
        $this->getJson("/api/v1/accounting/reports/general-ledger?from=2026-12-01&to=2026-12-31&account={$receivable}")->assertOk()
            ->assertJsonCount(1, 'data.accounts')
            ->assertJsonPath('data.accounts.0.lines.0.balance_cents', 110000)
            ->assertJsonPath('data.accounts.0.closing_cents', 55000);
        $this->getJson('/api/v1/accounting/reports/profit-and-loss?from=2026-12-31&to=2026-01-01')->assertUnprocessable()->assertJsonValidationErrors('from');
    }

    public function test_settings_choose_accounts_and_rebuild_reposts_old_records(): void
    {
        $this->authenticate($this->admin);
        $expense = $this->postJson('/api/v1/expenses', ['category' => 'materials', 'title' => 'Lumber', 'amount_cents' => 12000, 'spent_on' => '2026-11-02'])->json('data.id');
        $settings = $this->getJson('/api/v1/accounting/settings')->assertOk()->assertJsonPath('data.basis', 'accrual')->json('data');
        $materials = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Materials', 'type' => 'cost_of_sales'])->json('data.id');
        $bank = $this->postJson('/api/v1/accounting/accounts', ['name' => 'Checking', 'type' => 'bank'])->json('data.id');

        $body = ['basis' => 'cash', 'year_start_month' => 7, 'auto' => $settings['auto'], 'accounts' => $settings['accounts'], 'payment_methods' => ['check' => $bank], 'expense_categories' => ['materials' => $materials]];
        $this->putJson('/api/v1/accounting/settings', ['expense_categories' => ['materials' => $bank]] + $body)->assertUnprocessable()->assertJsonValidationErrors('expense_categories.materials');
        $this->putJson('/api/v1/accounting/settings', ['accounts' => ['sales' => $bank] + $settings['accounts']] + $body)->assertUnprocessable()->assertJsonValidationErrors('accounts.sales');
        $this->putJson('/api/v1/accounting/settings', $body)->assertOk()->assertJsonPath('data.basis', 'cash')->assertJsonPath('data.expense_categories.materials', $materials);

        // Mapped accounts can't be removed or turned off.
        $this->deleteJson("/api/v1/accounting/accounts/{$materials}")->assertConflict();
        $this->patchJson("/api/v1/accounting/accounts/{$bank}", ['active' => false])->assertUnprocessable();

        $this->assertSame(['uncategorised_expense' => 12000, 'cash' => -12000], $this->lines($this->entryFor('expense', $expense)));
        $this->postJson('/api/v1/accounting/rebuild')->assertOk()->assertJsonPath('data.posted.expense', 1);
        $this->assertSame([$materials => 12000, 'cash' => -12000], $this->lines($this->entryFor('expense', $expense)));

        // The financial year now starts in July, so the default report range does too.
        $this->getJson('/api/v1/accounting/reports/profit-and-loss')->assertOk()->assertJsonPath('data.from', '2026-07-01')->assertJsonPath('data.basis', 'cash');

        // Turning expenses off stops them posting.
        $this->putJson('/api/v1/accounting/settings', ['auto' => ['expense' => false] + $settings['auto']] + $body)->assertOk();
        $this->postJson('/api/v1/expenses', ['category' => 'other', 'title' => 'Coffee', 'amount_cents' => 500, 'spent_on' => '2026-12-02'])->assertCreated();
        $this->postJson('/api/v1/accounting/rebuild')->assertOk()->assertJsonPath('data.posted.expense', 0);
    }

    /** @return array<string, mixed> */
    private function journal(int $debit, int $credit, int $cents): array
    {
        return ['entry_date' => '2026-12-01', 'lines' => [
            ['account_id' => $debit, 'debit_cents' => $cents, 'credit_cents' => 0],
            ['account_id' => $credit, 'debit_cents' => 0, 'credit_cents' => $cents, 'description' => 'Other side'],
        ]];
    }

    private function entryFor(string $kind, int $id): ?LedgerEntry
    {
        return LedgerEntry::query()->where('source_type', $kind)->where('source_id', $id)->with('lines.account')->first();
    }

    /** @return array<string|int, int> built-in key (or account id) => signed cents, debit positive */
    private function lines(?LedgerEntry $entry): array
    {
        $this->assertNotNull($entry);
        $this->assertSame($entry->lines->sum('debit_cents'), $entry->lines->sum('credit_cents'), 'Entry balances');
        $lines = [];
        foreach ($entry->lines as $line) {
            $lines[$line->account->system_key ?? $line->account->id] = $line->debit_cents - $line->credit_cents;
        }

        return $lines;
    }

    private function invoice(array $overrides = []): array
    {
        return $overrides + [
            'title' => 'Deck build', 'customer_account_id' => $this->account->id, 'kind' => 'invoice', 'issue_date' => '2026-12-01',
            'items' => [['description' => 'Labor', 'quantity' => 2, 'unit_cents' => 50000]],
        ];
    }

    private function publishedInvoice(array $overrides = []): int
    {
        $id = $this->postJson('/api/v1/sales/documents', $this->invoice($overrides))->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

        return $id;
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
