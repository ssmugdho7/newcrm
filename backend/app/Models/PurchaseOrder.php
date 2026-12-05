<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** An order to a vendor: draft, sent, received (optionally recorded as an expense) or cancelled. */
class PurchaseOrder extends Model
{
    use HasCrmTrash;

    public const STATUSES = ['draft', 'sent', 'received', 'cancelled'];

    protected function casts(): array
    {
        return [
            'items' => 'array',
            'total_cents' => 'integer',
            'revision' => 'integer',
            'ordered_on' => 'immutable_date',
            'expected_on' => 'immutable_date',
            'received_on' => 'immutable_date',
        ];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class)->withTrashed();
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function expense(): BelongsTo
    {
        return $this->belongsTo(Expense::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function number(): string
    {
        return $this->number ?: 'PO-'.str_pad((string) $this->id, 6, '0', STR_PAD_LEFT);
    }
}
