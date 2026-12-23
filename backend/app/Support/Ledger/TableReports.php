<?php

namespace App\Support\Ledger;

use App\Models\Expense;
use App\Models\LedgerAccount;
use App\Models\LedgerEntry;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\VendorBill;
use App\Models\VendorBillPayment;
use App\Support\Phrases;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * The accounting reports that are plain tables: company cards, profit and loss month by month, who owes us and whom
 * we owe, spending by vendor, sales by customer, sales tax, and money in and out. They share one shape (columns, rows
 * and a total), so one screen and one spreadsheet file serve them all.
 *
 * A column's type says how to show it: text, day, money or count. "word" is text this app wrote, which the website
 * translates. A row may have a "link" to its record.
 */
final class TableReports
{
    /** Reports for a period, and reports for one day. */
    public const PERIOD = ['credit-cards', 'monthly-profit-and-loss', 'expenses-by-vendor', 'sales-by-customer', 'sales-tax', 'money-in-and-out'];

    public const DAY = ['receivables-ageing', 'payables-ageing'];

    private const AGES = ['current' => 'Not due yet', 'days_30' => '1–30 days late', 'days_60' => '31–60 days late', 'days_90' => '61–90 days late', 'older' => 'Over 90 days late'];

    /** @return list<string> */
    public static function names(): array
    {
        return [...self::PERIOD, ...self::DAY];
    }

    /** @return array<string, mixed> */
    public static function make(string $report, string $from, string $to, string $basis, ?int $account): array
    {
        [$tables, $extra] = match ($report) {
            'credit-cards' => self::creditCards($from, $to, $account),
            'monthly-profit-and-loss' => [self::monthly($from, $to, $basis), ['basis' => $basis]],
            'expenses-by-vendor' => [self::byVendor($from, $to), []],
            'sales-by-customer' => [self::byCustomer($from, $to), []],
            'sales-tax' => [self::salesTax($from, $to), []],
            'money-in-and-out' => [self::moneyInAndOut($from, $to), []],
            'receivables-ageing' => [self::receivables($to), []],
            'payables-ageing' => [self::payables($to), []],
        };

        return ['tables' => $tables] + $extra + (in_array($report, self::DAY, true) ? ['as_of' => $to] : ['from' => $from, 'to' => $to]);
    }

    /** The same tables as a file for Excel or Google Sheets. @param list<array<string, mixed>> $tables */
    public static function csv(array $tables): string
    {
        $file = fopen('php://temp', 'r+');
        fwrite($file, "\xEF\xBB\xBF");
        foreach ($tables as $index => $table) {
            $index > 0 && fwrite($file, "\n");
            fputcsv($file, [self::cell($table['title'])], escape: '');
            fputcsv($file, array_map(fn (array $column): string => self::cell($column['label']), $table['columns']), escape: '');
            foreach ([...$table['rows'], ...($table['total'] === null ? [] : [$table['total']])] as $row) {
                fputcsv($file, array_map(fn (array $column): string => $column['type'] === 'money'
                    ? (isset($row[$column['key']]) ? number_format($row[$column['key']] / 100, 2, '.', '') : '') : self::cell((string) ($row[$column['key']] ?? '')), $table['columns']), escape: '');
            }
        }
        rewind($file);

        return (string) stream_get_contents($file);
    }

    /** A cell a spreadsheet can't run as a formula. */
    private static function cell(string $value): string
    {
        return preg_match('/^[=+\-@\t\r]/', $value) === 1 && ! is_numeric($value) ? "'".$value : $value;
    }

    /**
     * What each company card was used for: owed before, charges, payments and owed now, then its charges by category,
     * by vendor and one by one.
     *
     * @return array{0: list<array<string, mixed>>, 1: array<string, mixed>}
     */
    private static function creditCards(string $from, string $to, ?int $account): array
    {
        $cards = LedgerReports::accounts()->where('type', 'credit_card')->when($account !== null, fn (Collection $all) => $all->where('id', $account))->values();
        $before = LedgerReports::netByAccount(null, CarbonImmutable::parse($from)->subDay()->toDateString());
        $entries = LedgerEntry::query()->whereDate('entry_date', '>=', $from)->whereDate('entry_date', '<=', $to)
            ->whereHas('lines', fn ($line) => $line->whereIn('ledger_account_id', $cards->pluck('id')))
            ->with('lines.account:id,name,number,type')->orderBy('entry_date')->orderBy('id')->limit(LedgerReports::LINE_LIMIT + 1)->get();
        $truncated = $entries->count() > LedgerReports::LINE_LIMIT;
        $entries = $entries->take(LedgerReports::LINE_LIMIT);
        $vendors = Expense::withTrashed()->whereIn('id', $entries->where('source_type', 'expense')->pluck('source_id'))->pluck('vendor', 'id');

        $summary = $byCategory = $byVendor = $details = [];
        foreach ($cards as $card) {
            $opening = $balance = -($before[$card->id] ?? 0);
            $charges = $payments = 0;
            $rows = [];
            foreach ($entries as $entry) {
                // What the company owes grows with credits.
                $change = (int) $entry->lines->where('ledger_account_id', $card->id)->sum(fn ($line): int => $line->credit_cents - $line->debit_cents);
                if ($change === 0) {
                    continue;
                }
                $balance += $change;
                $others = $entry->lines->where('ledger_account_id', '!=', $card->id);
                $category = $others->map(fn ($line): string => self::name($line->account))->unique()->implode(', ');
                $vendor = trim((string) ($entry->source_type === 'expense' ? $vendors[$entry->source_id] ?? '' : ''));
                if ($change > 0) {
                    $charges += $change;
                    foreach ($others as $line) {
                        $name = self::name($line->account);
                        $byCategory[$name] = ($byCategory[$name] ?? 0) + $line->debit_cents - $line->credit_cents;
                    }
                    $key = mb_strtolower($vendor);
                    $byVendor[$key] ??= ['vendor' => $vendor !== '' ? $vendor : 'No vendor', 'count' => 0, 'amount' => 0];
                    $byVendor[$key]['count']++;
                    $byVendor[$key]['amount'] += $change;
                } else {
                    $payments -= $change;
                }
                $rows[] = [
                    'date' => $entry->entry_date->toDateString(), 'what' => Phrases::book($entry->memo, in_array($entry->source_type, LedgerEntry::MANUAL, true)) ?? '', 'vendor' => $vendor, 'category' => $category,
                    'charge' => $change > 0 ? $change : null, 'payment' => $change < 0 ? -$change : null, 'balance' => $balance, 'link' => ['kind' => 'entry', 'id' => $entry->id],
                ];
            }
            $summary[] = ['card' => self::name($card), 'opening' => $opening, 'charges' => $charges, 'payments' => $payments, 'closing' => $balance, 'link' => ['kind' => 'account', 'id' => $card->id]];
            if ($rows !== []) {
                $details[] = self::table(self::name($card), ['date' => ['Date', 'day'], 'what' => ['What for', 'text'], 'vendor' => ['Vendor', 'text'], 'category' => ['Category', 'text'],
                    'charge' => ['Charge', 'money'], 'payment' => ['Payment or refund', 'money'], 'balance' => ['Owed', 'money']], $rows, ['charge', 'payment'], ['balance' => $balance], own: true);
            }
        }
        arsort($byCategory);
        usort($byVendor, fn (array $a, array $b): int => $b['amount'] <=> $a['amount']);
        $tables = [self::table('Company cards', ['card' => ['Card', 'text'], 'opening' => ['Owed before', 'money'], 'charges' => ['Charges', 'money'], 'payments' => ['Payments and refunds', 'money'], 'closing' => ['Owed now', 'money']],
            $summary, ['opening', 'charges', 'payments', 'closing'])];
        if ($byCategory !== []) {
            $tables[] = self::table('Charges by category', ['category' => ['Category', 'text'], 'amount' => ['Amount', 'money']],
                array_map(fn (string|int $name, int $cents): array => ['category' => (string) $name, 'amount' => $cents], array_keys($byCategory), $byCategory), ['amount']);
            $tables[] = self::table('Charges by vendor', ['vendor' => ['Vendor', 'text'], 'count' => ['Charges', 'count'], 'amount' => ['Amount', 'money']], $byVendor, ['count', 'amount']);
        }

        return [[...$tables, ...$details], ['truncated' => $truncated, 'account_id' => $account]];
    }

    /** @return list<array<string, mixed>> */
    private static function monthly(string $from, string $to, string $basis): array
    {
        $month = CarbonImmutable::parse($from)->startOfMonth();
        $last = CarbonImmutable::parse($to);
        $months = [];
        while ($month->lte($last)) {
            $months[$month->format('Y-m')] = [max($from, $month->toDateString()), min($to, $month->endOfMonth()->toDateString())];
            $month = $month->addMonth();
            if (count($months) > 12) {
                throw ValidationException::withMessages(['from' => 'Choose at most 12 months for this report.']);
            }
        }
        $columns = ['line' => ['Account', 'text']];
        $rows = $totals = [];
        foreach ($months as $key => [$start, $end]) {
            $columns[$key] = [$key, 'money'];
            $report = LedgerReports::profitAndLoss($start, $end, $basis);
            foreach ($report['sections'] as $section) {
                foreach ($section['rows'] as $row) {
                    $rows[$section['key']][$row['id']] ??= ['line' => $row['number'] ? $row['number'].' · '.$row['name'] : $row['name'], 'total' => 0, 'link' => ['kind' => 'account', 'id' => $row['id']]];
                    $rows[$section['key']][$row['id']][$key] = $row['amount_cents'];
                    $rows[$section['key']][$row['id']]['total'] += $row['amount_cents'];
                }
            }
            $totals[$key] = $report['net_income_cents'];
        }
        $columns['total'] = ['Total', 'money'];
        $names = ['income' => 'Income', 'cost_of_sales' => 'Cost of sales', 'expenses' => 'Expenses', 'other_income' => 'Other income', 'other_expense' => 'Other expenses'];
        $tables = [];
        foreach ($names as $key => $name) {
            if (isset($rows[$key])) {
                $tables[] = self::table($name, $columns, array_values($rows[$key]), [...array_keys($months), 'total']);
            }
        }
        $tables[] = self::table('Net income', $columns, [], [], $totals + ['total' => array_sum($totals), 'line' => 'Net income']);

        return $tables;
    }

    /** @return list<array<string, mixed>> */
    private static function byVendor(string $from, string $to): array
    {
        $vendors = [];
        foreach (Expense::query()->whereDate('spent_on', '>=', $from)->whereDate('spent_on', '<=', $to)->orderBy('id')->get(['vendor', 'amount_cents', 'category']) as $expense) {
            $name = Str::squish((string) $expense->vendor);
            $key = mb_strtolower($name);
            $vendors[$key] ??= ['vendor' => $name !== '' ? $name : 'No vendor', 'count' => 0, 'amount' => 0];
            $vendors[$key]['count']++;
            $vendors[$key]['amount'] += $expense->amount_cents;
        }
        usort($vendors, fn (array $a, array $b): int => $b['amount'] <=> $a['amount']);

        return [self::table('Expenses by vendor', ['vendor' => ['Vendor', 'text'], 'count' => ['Expenses', 'count'], 'amount' => ['Amount', 'money']], $vendors, ['count', 'amount'])];
    }

    /** @return list<array<string, mixed>> */
    private static function byCustomer(string $from, string $to): array
    {
        $customers = [];
        $row = function (?int $id, ?string $name) use (&$customers): string {
            $customers["c{$id}"] ??= ['customer' => $name ?? '', 'count' => 0, 'invoiced' => 0, 'credited' => 0, 'received' => 0, 'link' => ['kind' => 'customer', 'id' => $id]];

            return "c{$id}";
        };
        foreach (SalesDocument::query()->whereIn('kind', ['invoice', 'credit_note'])->where('status', 'published')->whereDate('issue_date', '>=', $from)->whereDate('issue_date', '<=', $to)
            ->with('customerAccount:id,name')->get(['id', 'kind', 'customer_account_id', 'total_cents']) as $document) {
            $key = $row($document->customer_account_id, $document->customerAccount?->name);
            $document->kind === 'invoice' ? $customers[$key]['count']++ : null;
            $customers[$key][$document->kind === 'invoice' ? 'invoiced' : 'credited'] += $document->total_cents;
        }
        // A credit note put on an invoice is not money received.
        foreach (SalesPayment::query()->where('method', '!=', SalesPayment::CREDIT)->whereDate('paid_on', '>=', $from)->whereDate('paid_on', '<=', $to)->whereHas('document')
            ->with('document:id,customer_account_id', 'document.customerAccount:id,name')->get(['id', 'sales_document_id', 'amount_cents']) as $payment) {
            $customers[$row($payment->document->customer_account_id, $payment->document->customerAccount?->name)]['received'] += $payment->amount_cents;
        }
        $customers = array_values($customers);
        usort($customers, fn (array $a, array $b): int => $b['invoiced'] <=> $a['invoiced'] ?: $b['received'] <=> $a['received']);

        return [self::table('Sales by customer', ['customer' => ['Customer', 'text'], 'count' => ['Invoices', 'count'], 'invoiced' => ['Invoiced', 'money'], 'credited' => ['Credit notes', 'money'], 'received' => ['Received', 'money']],
            $customers, ['count', 'invoiced', 'credited', 'received'])];
    }

    /** @return list<array<string, mixed>> */
    private static function salesTax(string $from, string $to): array
    {
        $rates = $invoices = [];
        foreach (SalesDocument::query()->whereIn('kind', ['invoice', 'credit_note'])->where('status', 'published')->whereDate('issue_date', '>=', $from)->whereDate('issue_date', '<=', $to)
            ->with('customerAccount:id,name')->orderBy('issue_date')->orderBy('id')->get() as $document) {
            $sign = $document->kind === 'invoice' ? 1 : -1;
            foreach ($document->taxBreakdown() as $tax) {
                $key = $tax['name'].'|'.$tax['rate_milli'];
                $rates[$key] ??= ['tax' => $tax['name'], 'rate' => rtrim(rtrim(number_format($tax['rate_milli'] / 1000, 3), '0'), '.').'%', 'count' => 0, 'amount' => 0];
                $rates[$key]['count']++;
                $rates[$key]['amount'] += $sign * $tax['cents'];
            }
            if ($document->tax_cents !== 0) {
                $invoices[] = ['date' => $document->issue_date->toDateString(), 'number' => $document->number(), 'customer' => $document->customerAccount?->name ?? '',
                    'before' => $sign * ($document->subtotal_cents - $document->discount_cents), 'amount' => $sign * $document->tax_cents, 'link' => ['kind' => 'sales', 'id' => $document->id]];
            }
        }

        return [
            self::table('Sales tax by rate', ['tax' => ['Tax', 'text'], 'rate' => ['Rate', 'text'], 'count' => ['Invoices', 'count'], 'amount' => ['Tax charged', 'money']], array_values($rates), ['count', 'amount']),
            ...($invoices === [] ? [] : [self::table('Invoices with tax', ['date' => ['Date', 'day'], 'number' => ['Number', 'text'], 'customer' => ['Customer', 'text'], 'before' => ['Before tax', 'money'], 'amount' => ['Tax charged', 'money']], $invoices, ['before', 'amount'])]),
        ];
    }

    /** Every bank and cash account: what was in it, what came in, what went out. @return list<array<string, mixed>> */
    private static function moneyInAndOut(string $from, string $to): array
    {
        $accounts = LedgerReports::accounts()->whereIn('type', ['bank', 'cash']);
        $before = LedgerReports::netByAccount(null, CarbonImmutable::parse($from)->subDay()->toDateString());
        $lines = DB::table('ledger_lines')->join('ledger_entries', 'ledger_entries.id', '=', 'ledger_lines.ledger_entry_id')->whereIn('ledger_account_id', $accounts->pluck('id'))
            ->where('entry_date', '>=', $from)->where('entry_date', '<', CarbonImmutable::parse($to)->addDay()->toDateString())
            ->groupBy('ledger_account_id', 'source_type')->selectRaw('ledger_account_id, source_type, SUM(debit_cents) as money_in, SUM(credit_cents) as money_out')->get();
        $rows = [];
        foreach ($accounts as $account) {
            $mine = $lines->where('ledger_account_id', $account->id);
            $opening = $before[$account->id] ?? 0;
            $in = (int) $mine->sum('money_in');
            $out = (int) $mine->sum('money_out');
            if ($opening !== 0 || $in !== 0 || $out !== 0) {
                $rows[] = ['account' => self::name($account), 'opening' => $opening, 'in' => $in, 'out' => $out, 'closing' => $opening + $in - $out, 'link' => ['kind' => 'account', 'id' => $account->id]];
            }
        }
        $names = ['journal' => 'Journal entry', 'transfer' => 'Transfer', 'invoice' => 'Invoice', 'credit_note' => 'Credit note', 'payment' => 'Payment', 'expense' => 'Expense', 'check' => 'Check', 'bank' => 'Bank transaction'];
        $sources = $lines->groupBy('source_type')->map(fn (Collection $group, string $source): array => ['source' => $names[$source] ?? $source, 'in' => (int) $group->sum('money_in'), 'out' => (int) $group->sum('money_out')])
            ->sortByDesc(fn (array $row): int => $row['in'] + $row['out'])->values()->all();

        return [
            self::table('Bank and cash accounts', ['account' => ['Account', 'text'], 'opening' => ['Opening balance', 'money'], 'in' => ['Money in', 'money'], 'out' => ['Money out', 'money'], 'closing' => ['Closing balance', 'money']], $rows, ['opening', 'in', 'out', 'closing']),
            ...($sources === [] ? [] : [self::table('Where it came from and went', ['source' => ['Record', 'word'], 'in' => ['Money in', 'money'], 'out' => ['Money out', 'money']], $sources, ['in', 'out'])]),
        ];
    }

    /** @return list<array<string, mixed>> */
    private static function receivables(string $day): array
    {
        $paid = SalesPayment::query()->whereDate('paid_on', '<=', $day)->groupBy('sales_document_id')->selectRaw('sales_document_id, SUM(amount_cents) as paid')->pluck('paid', 'sales_document_id');
        $open = SalesDocument::query()->where('kind', 'invoice')->where('status', 'published')->whereDate('issue_date', '<=', $day)->with('customerAccount:id,name')
            ->get(['id', 'customer_account_id', 'issue_date', 'due_date', 'total_cents'])
            ->map(fn (SalesDocument $invoice): array => ['id' => $invoice->customer_account_id, 'name' => $invoice->customerAccount?->name ?? '', 'due' => $invoice->due_date?->toDateString(), 'left' => $invoice->total_cents - (int) ($paid[$invoice->id] ?? 0)]);

        return [self::ageing('Who owes us', 'Customer', 'customer', $open, $day)];
    }

    /** @return list<array<string, mixed>> */
    private static function payables(string $day): array
    {
        $paid = VendorBillPayment::query()->whereDate('paid_on', '<=', $day)->groupBy('vendor_bill_id')->selectRaw('vendor_bill_id, SUM(amount_cents) as paid')->pluck('paid', 'vendor_bill_id');
        $open = VendorBill::query()->whereNull('voided_at')->whereDate('billed_on', '<=', $day)->with('vendor')
            ->get(['id', 'vendor_id', 'due_on', 'amount_cents'])
            ->map(fn (VendorBill $bill): array => ['id' => $bill->vendor_id, 'name' => $bill->vendor?->name ?? '', 'due' => $bill->due_on?->toDateString(), 'left' => $bill->amount_cents - (int) ($paid[$bill->id] ?? 0)]);

        return [self::ageing('Whom we owe', 'Vendor', 'vendor', $open, $day)];
    }

    /** @param Collection<int, array{id: ?int, name: string, due: ?string, left: int}> $open @return array<string, mixed> */
    private static function ageing(string $title, string $who, string $kind, Collection $open, string $day): array
    {
        $today = CarbonImmutable::parse($day);
        $rows = [];
        foreach ($open as $item) {
            if ($item['left'] <= 0) {
                continue;
            }
            $late = $item['due'] !== null && $item['due'] < $day ? (int) CarbonImmutable::parse($item['due'])->diffInDays($today) : 0;
            $age = match (true) {
                $late === 0 => 'current', $late <= 30 => 'days_30', $late <= 60 => 'days_60', $late <= 90 => 'days_90', default => 'older'
            };
            $rows[$item['id']] ??= ['name' => $item['name']] + array_fill_keys(array_keys(self::AGES), 0) + ['total' => 0, 'link' => ['kind' => $kind, 'id' => $item['id']]];
            $rows[$item['id']][$age] += $item['left'];
            $rows[$item['id']]['total'] += $item['left'];
        }
        usort($rows, fn (array $a, array $b): int => $b['total'] <=> $a['total']);

        return self::table($title, ['name' => [$who, 'text']] + array_map(fn (string $label): array => [$label, 'money'], self::AGES) + ['total' => ['Total', 'money']], $rows, [...array_keys(self::AGES), 'total']);
    }

    /**
     * @param  array<string, array{0: string, 1: string}>  $columns  key => label and type
     * @param  list<array<string, mixed>>  $rows
     * @param  list<string>  $sums  columns added up in the last row
     * @param  array<string, mixed>|null  $total  values for the last row
     * @param  bool  $own  the title is a name from this company's data, not words of this app
     * @return array<string, mixed>
     */
    private static function table(string $title, array $columns, array $rows, array $sums, ?array $total = null, bool $own = false): array
    {
        $first = array_key_first($columns);

        return [
            'title' => $title, 'own' => $own,
            'columns' => array_map(fn (string $key, array $column): array => ['key' => $key, 'label' => $column[0], 'type' => $column[1]], array_map(strval(...), array_keys($columns)), $columns),
            'rows' => $rows,
            'total' => $rows === [] && $total === null ? null : ($total ?? []) + array_combine($sums, array_map(fn (string $key): int => array_sum(array_column($rows, $key)), $sums)) + [$first => 'Total'],
        ];
    }

    private static function name(LedgerAccount $account): string
    {
        return $account->number ? $account->number.' · '.$account->name : $account->name;
    }
}
