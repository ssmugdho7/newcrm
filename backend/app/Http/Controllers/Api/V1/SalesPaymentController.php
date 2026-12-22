<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\RecordActivity;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\Phone\AutomaticTexts;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Payments recorded against published invoices. The invoice keeps a running
 * paid_cents total, updated in the same transaction as each payment change.
 */
class SalesPaymentController extends Controller
{
    public function store(Request $request, int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'amount_cents' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'paid_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:today', 'after:2000-01-01'],
            'method' => ['required', 'string', Rule::in(SalesPayment::METHODS)],
            'reference' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $payment = DB::transaction(function () use ($request, $document, $input): SalesPayment {
            $invoice = SalesDocument::query()->lockForUpdate()->findOrFail($document);
            abort_unless($invoice->kind === 'invoice' && $invoice->status === 'published', 409, 'Payments can only be recorded on published invoices.');
            if ($input['amount_cents'] > $invoice->balanceCents()) {
                throw ValidationException::withMessages(['amount_cents' => 'The payment is more than the balance due.']);
            }
            $payment = new SalesPayment;
            $payment->forceFill([
                'sales_document_id' => $invoice->id,
                'amount_cents' => $input['amount_cents'],
                'paid_on' => $input['paid_on'],
                'method' => $input['method'],
                'reference' => $input['reference'] ?? null,
                'note' => $input['note'] ?? null,
                'recorded_by' => $request->user()->id,
            ])->save();
            $invoice->forceFill(['paid_cents' => $invoice->paid_cents + $payment->amount_cents])->save();
            RecordActivity::document($invoice, 'payment.recorded', 'Recorded a payment of '.RecordActivity::money($payment->amount_cents).' ('.str_replace('_', ' ', $payment->method).')');

            return $payment;
        }, 3);
        AutomaticTexts::payment($payment);
        TelegramAlerts::payment($payment);

        return response()->json(['data' => ['id' => $payment->id, 'amount_cents' => $payment->amount_cents]], 201);
    }

    /** Uses part or all of a published credit note to pay a published invoice of the same customer. */
    public function applyCredit(Request $request, int $document): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            'invoice_id' => ['required', 'integer'],
            'amount_cents' => ['required', 'integer', 'min:1', 'max:100000000000'],
        ]);
        $payment = DB::transaction(function () use ($request, $document, $input): SalesPayment {
            // Lock in id order so two applications can't deadlock.
            $ids = [$document, (int) $input['invoice_id']];
            sort($ids);
            $locked = SalesDocument::query()->whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $credit = $locked->get($document) ?? abort(404);
            $invoice = $locked->get((int) $input['invoice_id']);
            abort_unless($credit->kind === 'credit_note' && $credit->status === 'published', 409, 'Only a published credit note can be applied.');
            if ($invoice === null || $invoice->kind !== 'invoice' || $invoice->status !== 'published' || $invoice->customer_account_id !== $credit->customer_account_id) {
                throw ValidationException::withMessages(['invoice_id' => 'Choose a published invoice of the same customer.']);
            }
            $available = $credit->total_cents - $credit->paid_cents;
            if ($input['amount_cents'] > $available || $input['amount_cents'] > $invoice->balanceCents()) {
                throw ValidationException::withMessages(['amount_cents' => 'The amount is more than the credit left or the invoice balance.']);
            }
            $payment = new SalesPayment;
            $payment->forceFill([
                'sales_document_id' => $invoice->id, 'credit_note_id' => $credit->id, 'amount_cents' => $input['amount_cents'],
                'paid_on' => BusinessDay::date(), 'method' => SalesPayment::CREDIT, 'reference' => $credit->number(), 'recorded_by' => $request->user()->id,
            ])->save();
            $invoice->forceFill(['paid_cents' => $invoice->paid_cents + $payment->amount_cents])->save();
            $credit->forceFill(['paid_cents' => $credit->paid_cents + $payment->amount_cents])->save();
            RecordActivity::document($invoice, 'credit.applied', 'Applied '.RecordActivity::money($payment->amount_cents).' from credit note '.$credit->number());
            RecordActivity::document($credit, 'credit.applied', 'Applied '.RecordActivity::money($payment->amount_cents).' to invoice '.$invoice->number());

            return $payment;
        }, 3);
        AutomaticTexts::payment($payment);

        return response()->json(['data' => ['id' => $payment->id, 'amount_cents' => $payment->amount_cents]], 201);
    }

    public function destroy(Request $request, int $payment): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        DB::transaction(function () use ($request, $payment): void {
            $record = SalesPayment::query()->findOrFail($payment);
            $invoice = SalesDocument::query()->lockForUpdate()->findOrFail($record->sales_document_id);
            $record = SalesPayment::query()->lockForUpdate()->findOrFail($payment);
            $record->moveToTrash($request->user());
            RecordActivity::document($invoice, 'payment.removed', 'Removed a payment of '.RecordActivity::money($record->amount_cents).' (moved to Trash)');
            $invoice->forceFill(['paid_cents' => (int) SalesPayment::where('sales_document_id', $invoice->id)->sum('amount_cents')])->save();
            if ($record->credit_note_id !== null) {
                // Removing an applied credit gives the amount back to the credit note.
                $credit = SalesDocument::query()->lockForUpdate()->findOrFail($record->credit_note_id);
                $credit->forceFill(['paid_cents' => (int) SalesPayment::where('credit_note_id', $credit->id)->sum('amount_cents')])->save();
            }
        }, 3);

        return response()->noContent();
    }
}
