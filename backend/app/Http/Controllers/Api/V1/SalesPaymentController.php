<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Support\Permissions;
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

            return $payment;
        }, 3);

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
            $invoice->forceFill(['paid_cents' => (int) SalesPayment::where('sales_document_id', $invoice->id)->sum('amount_cents')])->save();
        }, 3);

        return response()->noContent();
    }
}
