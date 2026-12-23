<?php

namespace App\Support\Ledger;

use App\Models\Expense;
use App\Models\LedgerCheck;
use App\Models\LedgerEntry;
use App\Models\LedgerLine;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Support\Bank\BankMatching;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/**
 * Automatic posting, with the legacy accounting module's rules:
 *
 * - A published invoice debits receivable for its total and credits sales; a discount is debited
 *   to discounts given and tax is credited to sales tax payable.
 * - A published credit note posts the same lines the other way round.
 * - A payment debits the account for its payment method (cash by default) and credits receivable.
 *   Applying a credit note to an invoice moves nothing between accounts, so it does not post.
 * - An expense debits the account for its category (uncategorised by default) and credits the card or bank account it
 *   was paid with (cash by default).
 *
 * Each record has at most one entry. Saving the record rewrites it; drafts, void documents and
 * records in Trash have none. Turning a kind off stops new posting; rebuild() applies settings to
 * everything already recorded.
 */
final class LedgerPosting
{
    public static function sync(Model $record): void
    {
        match (true) {
            $record instanceof SalesDocument => self::syncDocument($record),
            $record instanceof SalesPayment => self::syncPayment($record),
            $record instanceof Expense => self::syncExpense($record),
            default => null,
        };
    }

    public static function syncDocument(SalesDocument $document): void
    {
        if (! in_array($document->kind, ['invoice', 'credit_note'], true)) {
            return;
        }
        $live = $document->exists && ! $document->trashed() && $document->status === 'published';
        $settings = LedgerSettings::current();
        if (! $live || ! $settings['auto'][$document->kind]) {
            self::remove($document->kind, $document->id);
        } else {
            $total = (int) $document->total_cents;
            $tax = (int) $document->tax_cents;
            $discount = (int) $document->discount_cents;
            // Sales takes whatever is left, so adjustments and rounding always balance.
            $sales = $total - $tax + $discount;
            $sign = $document->kind === 'invoice' ? 1 : -1;
            $what = $document->kind === 'invoice' ? 'Invoice' : 'Credit note';
            self::write($document->kind, $document->id, [
                'entry_date' => ($document->issue_date ?? $document->created_at)->toDateString(),
                'number' => $document->number(),
                'memo' => $what.' '.$document->number(),
                'customer_account_id' => $document->customer_account_id,
            ], [
                [LedgerSettings::account('receivable'), $sign * $total, null],
                [LedgerSettings::account('discounts'), $sign * $discount, 'Discount'],
                [LedgerSettings::account('sales'), -$sign * $sales, null],
                [LedgerSettings::account('sales_tax'), -$sign * $tax, 'Tax'],
            ]);
        }

        if ($document->kind === 'invoice' && $document->exists) {
            SalesPayment::withTrashed()->where('sales_document_id', $document->id)->get()->each(fn (SalesPayment $payment) => self::syncPayment($payment, $document));
        }
    }

    public static function syncPayment(SalesPayment $payment, ?SalesDocument $document = null): void
    {
        $document ??= SalesDocument::withTrashed()->find($payment->sales_document_id);
        $live = $payment->exists && ! $payment->trashed() && $payment->method !== SalesPayment::CREDIT
            && $document !== null && ! $document->trashed() && $document->kind === 'invoice';
        if (! $live || ! LedgerSettings::current()['auto']['payment']) {
            self::remove('payment', $payment->id);

            return;
        }
        $amount = (int) $payment->amount_cents;
        self::write('payment', $payment->id, [
            'entry_date' => $payment->paid_on->toDateString(),
            'number' => $payment->reference ? mb_substr($payment->reference, 0, 60) : null,
            'memo' => 'Payment for invoice '.$document->number(),
            'customer_account_id' => $document->customer_account_id,
        ], [
            [LedgerSettings::depositFor($payment->method), $amount, null],
            [LedgerSettings::account('receivable'), -$amount, null],
        ]);
    }

    public static function syncExpense(Expense $expense): void
    {
        if (! $expense->exists || $expense->trashed() || ! LedgerSettings::current()['auto']['expense']) {
            self::remove('expense', $expense->id);

            return;
        }
        $amount = (int) $expense->amount_cents;
        self::write('expense', $expense->id, [
            'entry_date' => $expense->spent_on->toDateString(),
            'number' => null,
            'memo' => mb_substr('Expense: '.$expense->title.($expense->vendor ? ' ('.$expense->vendor.')' : ''), 0, 500),
            'customer_account_id' => $expense->customer_account_id,
        ], [
            [LedgerSettings::expenseFor($expense->category), $amount, null],
            [$expense->paidFrom()->value('id') ?? LedgerSettings::account('paid_from'), -$amount, null],
        ]);
    }

    /**
     * Posts every invoice, credit note, payment and expense again with the current settings.
     * Journal entries and transfers are left alone.
     *
     * @return array<string, int> entries written per kind
     */
    public static function rebuild(): array
    {
        return DB::transaction(function (): array {
            // Reconciliation marks survive when the same record posts the same line again.
            $marks = DB::table('ledger_lines')->join('ledger_entries', 'ledger_entries.id', '=', 'ledger_lines.ledger_entry_id')
                ->whereIn('ledger_entries.source_type', LedgerEntry::AUTOMATIC)->whereNotNull('ledger_lines.reconciliation_id')
                ->get(['ledger_entries.source_type', 'ledger_entries.source_id', 'ledger_lines.ledger_account_id', 'ledger_lines.debit_cents', 'ledger_lines.credit_cents', 'ledger_lines.reconciliation_id']);
            LedgerEntry::query()->whereIn('source_type', LedgerEntry::AUTOMATIC)->delete();
            LedgerSettings::ensureSystemAccounts();
            SalesDocument::query()->whereIn('kind', ['invoice', 'credit_note'])->where('status', 'published')
                ->lazyById(200)->each(fn (SalesDocument $document) => self::syncDocument($document));
            Expense::query()->lazyById(200)->each(fn (Expense $expense) => self::syncExpense($expense));
            foreach ($marks as $mark) {
                $line = DB::table('ledger_lines')->join('ledger_entries', 'ledger_entries.id', '=', 'ledger_lines.ledger_entry_id')
                    ->where('ledger_entries.source_type', $mark->source_type)->where('ledger_entries.source_id', $mark->source_id)
                    ->where('ledger_lines.ledger_account_id', $mark->ledger_account_id)->where('ledger_lines.debit_cents', $mark->debit_cents)
                    ->where('ledger_lines.credit_cents', $mark->credit_cents)->whereNull('ledger_lines.reconciliation_id')->value('ledger_lines.id');
                if ($line !== null) {
                    DB::table('ledger_lines')->where('id', $line)->update(['reconciliation_id' => $mark->reconciliation_id]);
                }
            }
            BankMatching::recheckAll();

            return collect(LedgerEntry::AUTOMATIC)->mapWithKeys(fn (string $kind): array => [$kind => LedgerEntry::query()->where('source_type', $kind)->count()])->all();
        });
    }

    public static function remove(string $kind, ?int $id): void
    {
        if ($id !== null) {
            LedgerEntry::query()->where('source_type', $kind)->where('source_id', $id)->delete();
            BankMatching::recheck($kind, $id);
        }
    }

    /**
     * Writes one record's entry. Lines are [account id, signed cents (debit positive), description];
     * lines on the same account are combined and empty ones dropped.
     *
     * @param  array<string, mixed>  $values
     * @param  list<array{0: int, 1: int, 2: ?string}>  $lines
     */
    private static function write(string $kind, int $id, array $values, array $lines): void
    {
        $merged = [];
        foreach ($lines as [$account, $cents, $description]) {
            $merged[$account] ??= ['cents' => 0, 'description' => $description];
            $merged[$account]['cents'] += $cents;
        }
        $merged = array_filter($merged, fn (array $line): bool => $line['cents'] !== 0);
        if ($merged === []) {
            self::remove($kind, $id);

            return;
        }

        DB::transaction(function () use ($kind, $id, $values, $merged): void {
            $entry = LedgerEntry::query()->firstOrNew(['source_type' => $kind, 'source_id' => $id]);
            $entry->fill($values)->save();
            $lines = [];
            foreach ($merged as $account => $line) {
                $lines[] = ['account' => (int) $account, 'debit' => max(0, $line['cents']), 'credit' => max(0, -$line['cents']), 'description' => $line['description']];
            }
            self::rewriteLines($entry, $lines);
        });
    }

    /**
     * Replaces an entry's lines. A line that comes back on the same account with the same amount
     * keeps its reconciliation mark, so saving a record again doesn't undo a bank reconciliation.
     *
     * @param  list<array{account: int, debit: int, credit: int, description: ?string}>  $lines
     */
    public static function rewriteLines(LedgerEntry $entry, array $lines): void
    {
        $marks = $entry->lines()->whereNotNull('reconciliation_id')->get(['ledger_account_id', 'debit_cents', 'credit_cents', 'reconciliation_id'])
            ->map(fn (LedgerLine $line): array => ['key' => $line->ledger_account_id.':'.$line->debit_cents.':'.$line->credit_cents, 'mark' => $line->reconciliation_id])->all();
        $entry->lines()->delete();
        foreach (array_values($lines) as $position => $line) {
            $key = $line['account'].':'.$line['debit'].':'.$line['credit'];
            $mark = null;
            foreach ($marks as $index => $candidate) {
                if ($candidate['key'] === $key) {
                    $mark = $candidate['mark'];
                    unset($marks[$index]);
                    break;
                }
            }
            $entry->lines()->create([
                'ledger_account_id' => $line['account'], 'debit_cents' => $line['debit'], 'credit_cents' => $line['credit'],
                'description' => $line['description'], 'position' => $position, 'reconciliation_id' => $mark,
            ]);
        }
        BankMatching::recheck($entry->source_type, $entry->source_id ?? $entry->id);
    }

    /** Posts an issued check (debit what it pays for, credit the bank); a void check has no entry. */
    public static function syncCheck(LedgerCheck $check): void
    {
        if ($check->isVoid()) {
            self::remove('check', $check->id);

            return;
        }
        DB::transaction(function () use ($check): void {
            $entry = LedgerEntry::query()->firstOrNew(['source_type' => 'check', 'source_id' => $check->id]);
            $entry->fill([
                'entry_date' => $check->check_date->toDateString(),
                'number' => 'Check '.$check->check_number,
                'memo' => mb_substr('Check '.$check->check_number.' to '.$check->payee.($check->memo ? ': '.$check->memo : ''), 0, 500),
                'created_by' => $entry->created_by ?? $check->created_by,
            ])->save();
            $lines = array_map(fn (array $line): array => ['account' => (int) $line['account_id'], 'debit' => (int) $line['amount_cents'], 'credit' => 0, 'description' => $line['description'] ?? null], $check->lines);
            $lines[] = ['account' => (int) $check->ledger_account_id, 'debit' => 0, 'credit' => (int) $check->amount_cents, 'description' => mb_substr($check->payee, 0, 255)];
            self::rewriteLines($entry, $lines);
        });
    }
}
