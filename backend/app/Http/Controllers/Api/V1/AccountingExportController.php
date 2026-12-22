<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\LedgerAccount;
use App\Models\LedgerEntry;
use App\Models\LedgerLine;
use App\Support\BusinessDay;
use App\Support\Ledger\LedgerReports;
use App\Support\Ledger\LedgerSettings;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

/**
 * Exports for an accountant's QuickBooks: the chart of accounts and the journal, as an IIF file for
 * QuickBooks Desktop or a CSV file for QuickBooks Online's journal entry import. Needs
 * accounting.view. Sub-accounts are written "Main account:Sub-account", as QuickBooks expects.
 */
class AccountingExportController extends Controller
{
    public const FILES = ['accounts-iif', 'accounts-csv', 'journal-iif', 'journal-csv'];

    /** Most journal entries one export holds. */
    public const ENTRY_LIMIT = 5000;

    /** QuickBooks Desktop account types for ours. */
    private const IIF_TYPES = [
        'accounts_receivable' => 'AR', 'current_assets' => 'OCASSET', 'cash' => 'BANK', 'bank' => 'BANK', 'fixed_assets' => 'FIXASSET',
        'non_current_assets' => 'OASSET', 'accounts_payable' => 'AP', 'credit_card' => 'CCARD', 'current_liabilities' => 'OCLIAB',
        'non_current_liabilities' => 'LTLIAB', 'equity' => 'EQUITY', 'income' => 'INC', 'other_income' => 'EXINC',
        'cost_of_sales' => 'COGS', 'expenses' => 'EXP', 'other_expense' => 'EXEXP',
    ];

    /** QuickBooks Online account type names for ours, for the CSV chart of accounts. */
    private const QBO_TYPES = [
        'accounts_receivable' => 'Accounts receivable (A/R)', 'current_assets' => 'Other Current Assets', 'cash' => 'Bank', 'bank' => 'Bank',
        'fixed_assets' => 'Fixed Assets', 'non_current_assets' => 'Other Assets', 'accounts_payable' => 'Accounts payable (A/P)',
        'credit_card' => 'Credit Card', 'current_liabilities' => 'Other Current Liabilities', 'non_current_liabilities' => 'Long Term Liabilities',
        'equity' => 'Equity', 'income' => 'Income', 'other_income' => 'Other Income', 'cost_of_sales' => 'Cost of Goods Sold',
        'expenses' => 'Expenses', 'other_expense' => 'Other Expense',
    ];

    public function __invoke(Request $request, string $file): Response
    {
        Gate::authorize(Permissions::ACCOUNTING_VIEW);
        abort_unless(in_array($file, self::FILES, true), 404);
        $input = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:1990-01-01'],
            'to' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:2100-12-31'],
        ]);
        $accounts = LedgerReports::accounts()->keyBy('id');
        $names = $accounts->map(fn (LedgerAccount $account): string => $this->qbName($account, $accounts));
        [$kind, $format] = explode('-', $file);

        if ($kind === 'accounts') {
            $rows = $accounts->values()->map(fn (LedgerAccount $account): array => [$names[$account->id], $account, $account->parent_id !== null && $accounts->has($account->parent_id)]);
            $body = $format === 'iif' ? $this->accountsIif($rows) : $this->accountsCsv($rows);

            return $this->download($body, $format, 'chart-of-accounts');
        }

        $to = $input['to'] ?? BusinessDay::date();
        $from = $input['from'] ?? LedgerSettings::yearStart(CarbonImmutable::parse($to))->toDateString();
        if ($from > $to) {
            throw ValidationException::withMessages(['from' => 'The start date must be on or before the end date.']);
        }
        $query = LedgerEntry::query()->where('entry_date', '>=', $from)->where('entry_date', '<=', $to);
        if ((clone $query)->count() > self::ENTRY_LIMIT) {
            throw ValidationException::withMessages(['from' => 'That range has more than '.number_format(self::ENTRY_LIMIT).' entries. Export a shorter range, such as one quarter at a time.']);
        }
        $entries = $query->with(['lines', 'customerAccount:id,name'])->orderBy('entry_date')->orderBy('id')->get();
        $body = $format === 'iif' ? $this->journalIif($entries, $names) : $this->journalCsv($entries, $names, $accounts);

        return $this->download($body, $format, "journal-{$from}-to-{$to}");
    }

    /** "Main account:Sub-account" for sub-accounts; colons in names would split them, so they become dashes. */
    private function qbName(LedgerAccount $account, Collection $accounts): string
    {
        $clean = fn (string $name): string => trim(str_replace([':', "\t", "\r", "\n"], ['-', ' ', ' ', ' '], $name));
        $parent = $account->parent_id !== null ? $accounts->get($account->parent_id) : null;

        return ($parent ? $clean($parent->name).':' : '').$clean($account->name);
    }

    /** @param Collection<int, array{0: string, 1: LedgerAccount, 2: bool}> $rows */
    private function accountsIif(Collection $rows): string
    {
        $lines = [$this->tabs(['!ACCNT', 'NAME', 'ACCNTTYPE', 'ACCNUM', 'DESC', 'HIDDEN'])];
        // Main accounts first, so QuickBooks knows them before their sub-accounts.
        foreach ($rows->sortBy(fn (array $row): int => $row[2] ? 1 : 0) as [$name, $account]) {
            $lines[] = $this->tabs(['ACCNT', $name, self::IIF_TYPES[$account->type] ?? 'OCASSET', $account->number ?? '', $account->description ?? '', $account->active ? 'N' : 'Y']);
        }

        return implode("\r\n", $lines)."\r\n";
    }

    /** @param Collection<int, array{0: string, 1: LedgerAccount, 2: bool}> $rows */
    private function accountsCsv(Collection $rows): string
    {
        $lines = [$this->csv(['Account Name', 'Type', 'Detail Type', 'Account Number', 'Description', 'Active'])];
        foreach ($rows->sortBy(fn (array $row): int => $row[2] ? 1 : 0) as [$name, $account]) {
            $lines[] = $this->csv([$name, self::QBO_TYPES[$account->type] ?? 'Other Current Assets', $account->detail_type ?? '', $account->number ?? '', $account->description ?? '', $account->active ? 'Yes' : 'No']);
        }

        return implode("\r\n", $lines)."\r\n";
    }

    /**
     * QuickBooks Desktop general journal transactions: the first line is the TRNS, the rest SPL;
     * debits are positive amounts and credits negative.
     *
     * @param  Collection<int, LedgerEntry>  $entries
     * @param  Collection<int, string>  $names
     */
    private function journalIif(Collection $entries, Collection $names): string
    {
        $lines = [
            $this->tabs(['!TRNS', 'TRNSTYPE', 'DATE', 'ACCNT', 'NAME', 'AMOUNT', 'DOCNUM', 'MEMO']),
            $this->tabs(['!SPL', 'TRNSTYPE', 'DATE', 'ACCNT', 'NAME', 'AMOUNT', 'DOCNUM', 'MEMO']),
            '!ENDTRNS',
        ];
        foreach ($entries as $entry) {
            $date = $entry->entry_date->format('m/d/Y');
            foreach ($entry->lines->values() as $index => $line) {
                $lines[] = $this->tabs([$index === 0 ? 'TRNS' : 'SPL', 'GENERAL JOURNAL', $date, $names[$line->ledger_account_id] ?? '', $entry->customerAccount?->name ?? '',
                    $this->amount($line->debit_cents - $line->credit_cents), $this->docNumber($entry), $line->description ?? $entry->memo ?? '']);
            }
            $lines[] = 'ENDTRNS';
        }

        return implode("\r\n", $lines)."\r\n";
    }

    /**
     * QuickBooks Online journal entry import: one row per line, rows of an entry share its number.
     * Receivable and payable lines carry the customer's name, which QuickBooks requires there.
     *
     * @param  Collection<int, LedgerEntry>  $entries
     * @param  Collection<int, string>  $names
     * @param  Collection<int, LedgerAccount>  $accounts
     */
    private function journalCsv(Collection $entries, Collection $names, Collection $accounts): string
    {
        $lines = [$this->csv(['Journal No', 'Journal Date', 'Account Name', 'Debits', 'Credits', 'Description', 'Name', 'Memo'])];
        foreach ($entries as $entry) {
            foreach ($entry->lines as $line) {
                /** @var LedgerLine $line */
                $type = $accounts->get($line->ledger_account_id)?->type;
                $lines[] = $this->csv([$this->docNumber($entry), $entry->entry_date->format('m/d/Y'), $names[$line->ledger_account_id] ?? '',
                    $line->debit_cents ? $this->amount($line->debit_cents) : '', $line->credit_cents ? $this->amount($line->credit_cents) : '',
                    $line->description ?? '', in_array($type, ['accounts_receivable', 'accounts_payable'], true) ? ($entry->customerAccount?->name ?? '') : '', $entry->memo ?? '']);
            }
        }

        return implode("\r\n", $lines)."\r\n";
    }

    /** The entry's own number, or one made from its id so lines of one entry stay together. */
    private function docNumber(LedgerEntry $entry): string
    {
        return mb_substr($entry->number ?: 'CRM-'.$entry->id, 0, 21);
    }

    private function amount(int $cents): string
    {
        return ($cents < 0 ? '-' : '').number_format(abs($cents) / 100, 2, '.', '');
    }

    /** @param list<string> $values */
    private function tabs(array $values): string
    {
        return implode("\t", array_map(fn (string $value): string => $this->safe(str_replace(["\t", "\r", "\n", '"'], [' ', ' ', ' ', "'"], $value)), $values));
    }

    /** @param list<string> $values */
    private function csv(array $values): string
    {
        return implode(',', array_map(function (string $value): string {
            $value = $this->safe(str_replace(["\r", "\n"], ' ', $value));

            return preg_match('/[",]/', $value) ? '"'.str_replace('"', '""', $value).'"' : $value;
        }, $values));
    }

    /** Spreadsheet programs run cells that start with =, +, - or @: text cells get a leading quote. Amounts are left alone. */
    private function safe(string $value): string
    {
        return preg_match('/^[=+@]|^-(?!\d)/', $value) ? "'".$value : $value;
    }

    private function download(string $body, string $format, string $name): Response
    {
        return response($body, 200, [
            'Content-Type' => $format === 'iif' ? 'text/plain; charset=utf-8' : 'text/csv; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="'.$name.'.'.$format.'"',
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
