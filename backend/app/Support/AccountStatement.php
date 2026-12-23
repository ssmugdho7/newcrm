<?php

namespace App\Support;

use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use Carbon\CarbonImmutable;

/**
 * A customer's account statement for a date range, like the legacy CRM's statement: the balance
 * carried in, then each invoice (owed), payment and credit note (paid) in date order with a running
 * balance, and the balance due at the end. Only published invoices and credit notes count; drafts,
 * void documents and anything in Trash are left out. A credit note counts once, on its own date, so
 * the "credit" payments that apply it to invoices are not counted again.
 */
class AccountStatement
{
    /** @return array<string, mixed> */
    public static function build(CustomerAccount $account, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $documents = SalesDocument::query()->where('customer_account_id', $account->id)
            ->whereIn('kind', ['invoice', 'credit_note'])->where('status', 'published')->whereNotNull('issue_date')
            ->where('issue_date', '<=', $to->toDateString())->get(['id', 'kind', 'number', 'issue_date', 'due_date', 'total_cents']);
        $invoiceIds = SalesDocument::query()->where('customer_account_id', $account->id)->where('kind', 'invoice')->where('status', 'published')->pluck('id');
        $payments = SalesPayment::query()->whereIn('sales_document_id', $invoiceIds)->whereNull('credit_note_id')->where('method', '!=', SalesPayment::CREDIT)
            ->where('paid_on', '<=', $to->toDateString())->with('document:id,kind,number')->get(['id', 'sales_document_id', 'amount_cents', 'paid_on', 'method', 'reference']);

        $opening = 0;
        $lines = [];
        foreach ($documents as $document) {
            $amount = $document->kind === 'invoice' ? $document->total_cents : -$document->total_cents;
            if ($document->issue_date->lt($from)) {
                $opening += $amount;

                continue;
            }
            $lines[] = [
                'date' => $document->issue_date->toDateString(), 'order' => $document->kind === 'invoice' ? 0 : 2, 'id' => $document->id,
                'type' => $document->kind, 'document_id' => $document->id,
                'description' => Phrases::book($document->kind === 'invoice'
                    ? 'Invoice '.$document->number().($document->due_date ? ', due '.$document->due_date->format('M j, Y') : '')
                    : 'Credit note '.$document->number()),
                'amount_cents' => $amount,
            ];
        }
        foreach ($payments as $payment) {
            if ($payment->paid_on->lt($from)) {
                $opening -= $payment->amount_cents;

                continue;
            }
            $lines[] = [
                'date' => $payment->paid_on->toDateString(), 'order' => 1, 'id' => $payment->id,
                'type' => 'payment', 'document_id' => $payment->sales_document_id,
                'description' => Phrases::book('Payment on invoice '.$payment->document?->number().' ('.str_replace('_', ' ', $payment->method).($payment->reference ? ', '.$payment->reference : '').')'),
                'amount_cents' => -$payment->amount_cents,
            ];
        }
        usort($lines, fn (array $a, array $b): int => [$a['date'], $a['order'], $a['id']] <=> [$b['date'], $b['order'], $b['id']]);

        $balance = $opening;
        $totals = ['invoiced_cents' => 0, 'paid_cents' => 0, 'credited_cents' => 0];
        foreach ($lines as &$line) {
            $balance += $line['amount_cents'];
            $line['balance_cents'] = $balance;
            match ($line['type']) {
                'invoice' => $totals['invoiced_cents'] += $line['amount_cents'],
                'payment' => $totals['paid_cents'] -= $line['amount_cents'],
                default => $totals['credited_cents'] -= $line['amount_cents'],
            };
            unset($line['order']);
        }
        unset($line);

        return [
            'customer' => ['id' => $account->id, 'name' => $account->name],
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'opening_balance_cents' => $opening,
            ...$totals,
            'balance_due_cents' => $balance,
            'aging' => self::aging($account->id),
            'lines' => $lines,
        ];
    }

    /**
     * What is still unpaid today, by how late it is.
     *
     * @return array{current: int, days_30: int, days_60: int, older: int}
     */
    private static function aging(int $account): array
    {
        $today = BusinessDay::today();
        $aging = ['current' => 0, 'days_30' => 0, 'days_60' => 0, 'older' => 0];
        foreach (SalesDocument::query()->receivable()->where('customer_account_id', $account)->get(['id', 'due_date', 'total_cents', 'paid_cents']) as $invoice) {
            $late = $invoice->due_date === null ? 0 : (int) $invoice->due_date->diffInDays($today);
            $aging[$late <= 0 ? 'current' : ($late <= 30 ? 'days_30' : ($late <= 60 ? 'days_60' : 'older'))] += $invoice->total_cents - $invoice->paid_cents;
        }

        return $aging;
    }
}
