<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A price a vendor offered: received, then accepted or declined. An accepted quote can become one draft order. */
class VendorQuote extends Model
{
    use HasCrmTrash;

    public const STATUSES = ['received', 'accepted', 'declined'];

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
            'revision' => 'integer',
            'quoted_on' => 'immutable_date',
            'valid_until' => 'immutable_date',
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

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function expired(): bool
    {
        return $this->status === 'received' && $this->valid_until !== null && $this->valid_until->isPast() && ! $this->valid_until->isToday();
    }
}
