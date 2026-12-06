<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VendorBillPayment extends Model
{
    public const METHODS = ['bank_transfer', 'check', 'card', 'cash', 'other'];

    protected function casts(): array
    {
        return ['amount_cents' => 'integer', 'paid_on' => 'immutable_date'];
    }

    public function bill(): BelongsTo
    {
        return $this->belongsTo(VendorBill::class, 'vendor_bill_id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
