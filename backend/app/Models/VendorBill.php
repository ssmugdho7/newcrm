<?php

namespace App\Models;

use App\Support\BusinessDay;
use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** What the company owes a vendor. Its state comes from the payments made: unpaid, partly paid, paid or void. */
class VendorBill extends Model
{
    use HasCrmTrash;

    public const STATES = ['unpaid', 'partly_paid', 'paid', 'void'];

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
            'paid_cents' => 'integer',
            'revision' => 'integer',
            'billed_on' => 'immutable_date',
            'due_on' => 'immutable_date',
            'voided_at' => 'immutable_datetime',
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

    public function order(): BelongsTo
    {
        return $this->belongsTo(PurchaseOrder::class, 'purchase_order_id');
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

    public function payments(): HasMany
    {
        return $this->hasMany(VendorBillPayment::class)->orderBy('paid_on')->orderBy('id');
    }

    public function state(): string
    {
        return match (true) {
            $this->voided_at !== null => 'void',
            $this->paid_cents >= $this->amount_cents => 'paid',
            $this->paid_cents > 0 => 'partly_paid',
            default => 'unpaid',
        };
    }

    public function balanceCents(): int
    {
        return $this->voided_at !== null ? 0 : max(0, $this->amount_cents - $this->paid_cents);
    }

    public function overdue(): bool
    {
        return $this->balanceCents() > 0 && BusinessDay::hasPassed($this->due_on);
    }
}
