<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Validation\ValidationException;

class SalesPayment extends Model
{
    use HasCrmTrash {
        restoreFromTrash as private restoreRecord;
    }

    public const METHODS = ['bank_transfer', 'card', 'check', 'cash', 'square', 'other'];

    /** Set only by applying a credit note, never by hand. */
    public const CREDIT = 'credit';

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
            'paid_on' => 'immutable_date',
        ];
    }

    public function document(): BelongsTo
    {
        return $this->belongsTo(SalesDocument::class, 'sales_document_id');
    }

    public function creditNote(): BelongsTo
    {
        return $this->belongsTo(SalesDocument::class, 'credit_note_id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    /** Name in the Trash list: "$250.00 for invoice INV-000012". */
    public function getTrashTitleAttribute(): string
    {
        $document = SalesDocument::withTrashed()->find($this->sales_document_id);

        return '$'.number_format($this->amount_cents / 100, 2).($document ? ' for invoice '.$document->number() : '');
    }

    /** Puts the money back on the invoice (and takes it from the credit note it came from), as long as there is still room for it. */
    public function restoreFromTrash(): void
    {
        $documents = SalesDocument::query()->whereIn('id', array_filter([$this->sales_document_id, $this->credit_note_id]))
            ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        $invoice = $documents->get($this->sales_document_id);
        if ($invoice === null || $invoice->status !== 'published') {
            throw ValidationException::withMessages(['record' => 'Its invoice is void or deleted, so this payment cannot be restored.']);
        }
        if ($this->amount_cents > $invoice->balanceCents()) {
            throw ValidationException::withMessages(['record' => "Invoice {$invoice->number()} no longer has room for this payment. Remove the payment that replaced it first."]);
        }
        $credit = $this->credit_note_id === null ? null : $documents->get($this->credit_note_id);
        if ($this->credit_note_id !== null && ($credit === null || $credit->status !== 'published' || $this->amount_cents > $credit->total_cents - $credit->paid_cents)) {
            throw ValidationException::withMessages(['record' => 'The credit note it came from has been used or removed, so this payment cannot be restored.']);
        }
        $this->restoreRecord();
        $invoice->forceFill(['paid_cents' => $invoice->paid_cents + $this->amount_cents])->save();
        $credit?->forceFill(['paid_cents' => $credit->paid_cents + $this->amount_cents])->save();
        RecordActivity::document($invoice, 'payment.restored', 'Restored a payment of '.RecordActivity::money($this->amount_cents).' from Trash');
    }
}
