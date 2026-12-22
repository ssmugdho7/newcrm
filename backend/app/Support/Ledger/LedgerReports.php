<?php

namespace App\Support\Ledger;

use App\Models\LedgerAccount;
use App\Models\LedgerEntry;
use App\Support\Phrases;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Accounting reports, worked out from the ledger each time they are opened.
 *
 * Accrual basis uses the entries as posted. Cash basis leaves out invoices and credit notes and
 * treats each customer payment as income on the day it arrived, like the legacy module's cash
 * method: what was received, not what was billed.
 */
final class LedgerReports
{
    /** Most lines the general ledger returns at once. */
    public const LINE_LIMIT = 3000;

    /** @return Collection<int, LedgerAccount> */
    public static function accounts(): Collection
    {
        $order = array_flip(AccountTypes::keys());

        return LedgerAccount::query()->get()->sortBy(fn (LedgerAccount $account): string => sprintf('%02d|%s|%s', $order[$account->type] ?? 99, $account->number === null ? '~' : str_pad($account->number, 20, '0', STR_PAD_LEFT), mb_strtolower($account->name)))->values();
    }

    /**
     * Net debit per account (debits minus credits) for entries dated within the range.
     *
     * @return array<int, int>
     */
    public static function netByAccount(?string $from, ?string $to, string $basis = 'accrual'): array
    {
        $rows = DB::table('ledger_lines')
            ->join('ledger_entries', 'ledger_entries.id', '=', 'ledger_lines.ledger_entry_id')
            ->when($from !== null, fn ($query) => $query->where('ledger_entries.entry_date', '>=', $from))
            ->when($to !== null, fn ($query) => $query->where('ledger_entries.entry_date', '<', self::dayAfter($to)))
            ->when($basis === 'cash', fn ($query) => $query->whereNotIn('ledger_entries.source_type', ['invoice', 'credit_note']))
            ->groupBy('ledger_lines.ledger_account_id', 'ledger_entries.source_type')
            ->selectRaw('ledger_lines.ledger_account_id as account_id, ledger_entries.source_type as source_type, SUM(ledger_lines.debit_cents) as debit, SUM(ledger_lines.credit_cents) as credit')
            ->get();

        $receivable = $basis === 'cash' ? LedgerAccount::query()->where('type', 'accounts_receivable')->pluck('id')->all() : [];
        $net = [];
        foreach ($rows as $row) {
            $account = (int) $row->account_id;
            if ($row->source_type === 'payment' && in_array($account, $receivable, true)) {
                // Cash basis: the payment is income when received.
                $account = LedgerSettings::account('sales');
            }
            $net[$account] = ($net[$account] ?? 0) + (int) $row->debit - (int) $row->credit;
        }

        return $net;
    }

    /** @return array<string, mixed> */
    public static function profitAndLoss(string $from, string $to, string $basis): array
    {
        $net = self::netByAccount($from, $to, $basis);
        $accounts = self::accounts();
        $section = function (array $types, bool $credit) use ($accounts, $net): array {
            $rows = $accounts->filter(fn (LedgerAccount $account): bool => in_array($account->type, $types, true) && ($net[$account->id] ?? 0) !== 0)
                ->map(fn (LedgerAccount $account): array => self::row($account, $credit ? -$net[$account->id] : $net[$account->id]))->values()->all();

            return ['rows' => $rows, 'total_cents' => array_sum(array_column($rows, 'amount_cents'))];
        };
        $income = $section(['income'], true);
        $cost = $section(['cost_of_sales'], false);
        $expenses = $section(['expenses'], false);
        $otherIncome = $section(['other_income'], true);
        $otherExpense = $section(['other_expense'], false);
        $gross = $income['total_cents'] - $cost['total_cents'];
        $operating = $gross - $expenses['total_cents'];

        return [
            'from' => $from, 'to' => $to, 'basis' => $basis,
            'sections' => [
                ['key' => 'income', 'label' => 'Income'] + $income,
                ['key' => 'cost_of_sales', 'label' => 'Cost of sales'] + $cost,
                ['key' => 'expenses', 'label' => 'Expenses'] + $expenses,
                ['key' => 'other_income', 'label' => 'Other income'] + $otherIncome,
                ['key' => 'other_expense', 'label' => 'Other expenses'] + $otherExpense,
            ],
            'gross_profit_cents' => $gross,
            'operating_income_cents' => $operating,
            'net_income_cents' => $operating + $otherIncome['total_cents'] - $otherExpense['total_cents'],
        ];
    }

    /** @return array<string, mixed> */
    public static function balanceSheet(string $asOf, string $basis): array
    {
        $net = self::netByAccount(null, $asOf, $basis);
        $accounts = self::accounts();
        $groups = [];
        foreach (['asset' => false, 'liability' => true, 'equity' => true] as $group => $credit) {
            $sections = [];
            foreach (AccountTypes::typesIn($group) as $type) {
                $rows = $accounts->filter(fn (LedgerAccount $account): bool => $account->type === $type && ($net[$account->id] ?? 0) !== 0)
                    ->map(fn (LedgerAccount $account): array => self::row($account, $credit ? -$net[$account->id] : $net[$account->id]))->values()->all();
                if ($rows !== []) {
                    $sections[] = ['key' => $type, 'label' => AccountTypes::TYPES[$type]['label'], 'rows' => $rows, 'total_cents' => array_sum(array_column($rows, 'amount_cents'))];
                }
            }
            $groups[$group] = $sections;
        }

        // Income and expense accounts close into equity: earlier years as retained earnings, this year as net income.
        $earnings = fn (array $totals): int => -array_sum(array_intersect_key($totals, array_flip($accounts->filter(fn (LedgerAccount $account): bool => in_array(AccountTypes::group($account->type), ['income', 'expense'], true))->pluck('id')->all())));
        $allTime = $earnings($net);
        $yearStart = LedgerSettings::yearStart(CarbonImmutable::parse($asOf));
        $thisYear = $earnings(self::netByAccount($yearStart->toDateString(), $asOf, $basis));
        $computed = array_values(array_filter([
            ['id' => null, 'name' => 'Retained earnings', 'number' => null, 'type' => 'equity', 'amount_cents' => $allTime - $thisYear, 'computed' => true],
            ['id' => null, 'name' => 'Net income', 'number' => null, 'type' => 'equity', 'amount_cents' => $thisYear, 'computed' => true],
        ], fn (array $row): bool => $row['amount_cents'] !== 0));
        if ($computed !== []) {
            $groups['equity'][] = ['key' => 'earnings', 'label' => 'Earnings', 'rows' => $computed, 'total_cents' => array_sum(array_column($computed, 'amount_cents'))];
        }
        $total = fn (string $group): int => array_sum(array_column($groups[$group], 'total_cents'));

        return [
            'as_of' => $asOf, 'basis' => $basis, 'year_start' => $yearStart->toDateString(),
            'assets' => $groups['asset'], 'liabilities' => $groups['liability'], 'equity' => $groups['equity'],
            'total_assets_cents' => $total('asset'),
            'total_liabilities_cents' => $total('liability'),
            'total_equity_cents' => $total('equity'),
        ];
    }

    /** @return array<string, mixed> */
    public static function trialBalance(string $asOf, string $basis): array
    {
        $net = self::netByAccount(null, $asOf, $basis);
        $rows = self::accounts()->filter(fn (LedgerAccount $account): bool => ($net[$account->id] ?? 0) !== 0)
            ->map(fn (LedgerAccount $account): array => self::row($account, 0) + [
                'debit_cents' => max(0, $net[$account->id]), 'credit_cents' => max(0, -$net[$account->id]),
            ])->values()->all();

        return [
            'as_of' => $asOf, 'basis' => $basis, 'rows' => $rows,
            'total_debit_cents' => array_sum(array_column($rows, 'debit_cents')),
            'total_credit_cents' => array_sum(array_column($rows, 'credit_cents')),
        ];
    }

    /**
     * Every posting in the range, account by account, with opening and closing balances. Balances
     * are shown the way the account normally runs: a debit balance for assets and expenses, a
     * credit balance for the rest.
     *
     * @return array<string, mixed>
     */
    public static function generalLedger(string $from, string $to, ?int $accountId): array
    {
        $opening = self::netByAccount(null, CarbonImmutable::parse($from)->subDay()->toDateString());
        $lines = DB::table('ledger_lines')
            ->join('ledger_entries', 'ledger_entries.id', '=', 'ledger_lines.ledger_entry_id')
            ->where('ledger_entries.entry_date', '>=', $from)->where('ledger_entries.entry_date', '<', self::dayAfter($to))
            ->when($accountId !== null, fn ($query) => $query->where('ledger_lines.ledger_account_id', $accountId))
            ->orderBy('ledger_entries.entry_date')->orderBy('ledger_entries.id')->orderBy('ledger_lines.position')
            ->limit(self::LINE_LIMIT + 1)
            ->get(['ledger_lines.ledger_account_id', 'ledger_lines.debit_cents', 'ledger_lines.credit_cents', 'ledger_lines.description',
                'ledger_entries.id as entry_id', 'ledger_entries.entry_date', 'ledger_entries.number', 'ledger_entries.memo', 'ledger_entries.source_type', 'ledger_entries.source_id']);
        $truncated = $lines->count() > self::LINE_LIMIT;
        $byAccount = $lines->take(self::LINE_LIMIT)->groupBy('ledger_account_id');

        $accounts = self::accounts()->filter(fn (LedgerAccount $account): bool => $accountId !== null
            ? $account->id === $accountId
            : $byAccount->has($account->id) || ($opening[$account->id] ?? 0) !== 0);

        $sections = $accounts->map(function (LedgerAccount $account) use ($opening, $byAccount): array {
            $sign = AccountTypes::debitNormal($account->type) ? 1 : -1;
            $balance = $sign * ($opening[$account->id] ?? 0);
            $openingBalance = $balance;
            $rows = [];
            foreach ($byAccount->get($account->id, collect()) as $line) {
                $balance += $sign * ((int) $line->debit_cents - (int) $line->credit_cents);
                $written = in_array($line->source_type, LedgerEntry::MANUAL, true);
                $memo = Phrases::book($line->memo, $written);
                $rows[] = [
                    'entry_id' => (int) $line->entry_id, 'date' => substr((string) $line->entry_date, 0, 10), 'number' => Phrases::book($line->number, $written),
                    'memo' => $line->description ? trim(($memo ?? '').' · '.Phrases::book($line->description, $written), ' ·') : $memo,
                    'source_type' => $line->source_type, 'source_id' => $line->source_id === null ? null : (int) $line->source_id,
                    'debit_cents' => (int) $line->debit_cents, 'credit_cents' => (int) $line->credit_cents, 'balance_cents' => $balance,
                ];
            }

            return self::row($account, 0) + [
                'opening_cents' => $openingBalance, 'closing_cents' => $balance, 'lines' => $rows,
                'debit_cents' => array_sum(array_column($rows, 'debit_cents')), 'credit_cents' => array_sum(array_column($rows, 'credit_cents')),
            ];
        })->values()->all();

        return ['from' => $from, 'to' => $to, 'account_id' => $accountId, 'accounts' => $sections, 'truncated' => $truncated];
    }

    /** Upper bounds compare with the next day, so a date stored with a midnight time (SQLite) still counts. */
    private static function dayAfter(string $day): string
    {
        return CarbonImmutable::parse($day)->addDay()->toDateString();
    }

    /** @return array{id: int, name: string, number: ?string, type: string, amount_cents: int} */
    private static function row(LedgerAccount $account, int $amount): array
    {
        return ['id' => $account->id, 'name' => $account->name, 'number' => $account->number, 'type' => $account->type, 'amount_cents' => $amount];
    }
}
