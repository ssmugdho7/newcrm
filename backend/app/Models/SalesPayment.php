<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SalesPayment extends Model
{
    use HasCrmTrash;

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
}
