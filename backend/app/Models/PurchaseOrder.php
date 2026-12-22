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

    protected $hidden = ['public_hash'];

    protected function casts(): array
    {
        return [
            'items' => 'array',
            'total_cents' => 'integer',
            'revision' => 'integer',
            'ordered_on' => 'immutable_date',
            'expected_on' => 'immutable_date',
            'received_on' => 'immutable_date',
            'last_emailed_at' => 'immutable_datetime',
            'receipt_confirmed_at' => 'immutable_datetime',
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

    /** Booked as a job cost. An expense in Trash doesn't count: it is out of the books, so this record is free again. */
    public function booked(): bool
    {
        return $this->expense_id !== null && $this->expense !== null;
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** The private page the vendor opens from the email, while the order is live. */
    public function publicPath(): ?string
    {
        return $this->public_hash !== null && in_array($this->status, ['sent', 'received'], true) ? "/purchase-order/{$this->id}/{$this->public_hash}" : null;
    }

    public function number(): string
    {
        return $this->number ?: 'PO-'.str_pad((string) $this->id, 6, '0', STR_PAD_LEFT);
    }
}
