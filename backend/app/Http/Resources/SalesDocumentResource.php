<?php

namespace App\Http\Resources;

use App\Enums\UserRole;
use App\Models\SalesPayment;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SalesDocumentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $detail = $request->routeIs('sales.show', 'portal.documents.show', 'public.documents.show');
        $public = $request->routeIs('public.documents.show');
        $staff = ! $public && $request->user()?->role !== UserRole::Customer;

        return [
            'id' => $this->id,
            'number' => $this->number(),
            'kind' => $this->kind,
            'status' => $this->status,
            'title' => $this->title,
            'notes' => $this->when($detail, fn () => $this->notes),
            'items' => $this->when($detail, fn () => $this->items),
            'schedule' => $this->when($detail && $this->kind !== 'credit_note', fn () => $this->installments()),
            'subtotal_cents' => $this->subtotal_cents,
            'discount_cents' => $this->discount_cents,
            'discount_percent_bp' => $this->discount_percent_bp,
            'tax_basis_points' => $this->tax_basis_points,
            'tax_cents' => $this->tax_cents,
            'adjustment_cents' => $this->adjustment_cents,
            'tax_breakdown' => $this->when($detail, fn () => $this->taxBreakdown()),
            'total_cents' => $this->total_cents,
            'paid_cents' => $this->paid_cents,
            'balance_cents' => $this->balanceCents(),
            'due_now_cents' => $this->when($detail && $this->kind === 'invoice', fn () => $this->dueNowCents()),
            'credit_left_cents' => $this->when($this->kind === 'credit_note', fn () => max(0, $this->total_cents - $this->paid_cents)),
            'applied_to' => $this->when($this->kind === 'credit_note' && $this->relationLoaded('applications'), fn () => $this->applications->map(fn (SalesPayment $payment): array => [
                'id' => $payment->id,
                'amount_cents' => $payment->amount_cents,
                'paid_on' => $payment->paid_on->toDateString(),
                'invoice' => $payment->document ? ['id' => $payment->document->id, 'number' => $payment->document->number()] : null,
            ])),
            'payment_status' => $this->paymentStatus(),
            'issue_date' => $this->issue_date?->toDateString(),
            'due_date' => $this->due_date?->toDateString(),
            'recurrence' => $this->when($staff, fn () => $this->recurrence),
            'next_recurs_on' => $this->when($staff, fn () => $this->next_recurs_on?->toDateString()),
            'recurrence_ends_on' => $this->when($staff, fn () => $this->recurrence_ends_on?->toDateString()),
            'revision' => $this->revision,
            'customer' => $this->whenLoaded('customerAccount', fn () => [
                'id' => $this->customerAccount->id,
                'name' => $this->customerAccount->name,
            ]),
            'source' => $this->when($staff && $this->relationLoaded('source') && $this->source !== null, fn () => [
                'id' => $this->source->id, 'number' => $this->source->number(), 'kind' => $this->source->kind,
            ]),
            'contract' => $this->when($staff && $this->relationLoaded('agreement') && $this->agreement !== null, fn () => [
                'id' => $this->agreement->id, 'number' => $this->agreement->number(), 'title' => $this->agreement->title,
            ]),
            'converted_invoice' => $this->when($staff && $this->relationLoaded('convertedInvoice') && $this->convertedInvoice !== null, fn () => [
                'id' => $this->convertedInvoice->id, 'number' => $this->convertedInvoice->number(),
            ]),
            'payments' => $this->whenLoaded('payments', fn () => $this->payments->map(fn (SalesPayment $payment): array => [
                'id' => $payment->id,
                'amount_cents' => $payment->amount_cents,
                'paid_on' => $payment->paid_on->toDateString(),
                'method' => $payment->method,
                'reference' => $payment->reference,
                'credit_note_id' => $staff ? $payment->credit_note_id : null,
                'note' => $staff ? $payment->note : null,
                'recorded_by' => $staff ? $payment->recorder?->name : null,
            ])),
            'public_path' => $this->when($staff && $this->status !== 'draft', fn () => $this->publicPath()),
            'published_at' => $this->published_at?->toISOString(),
            'voided_at' => $this->voided_at?->toISOString(),
        ];
    }
}
