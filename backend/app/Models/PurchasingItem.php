<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A material or service the company buys, with its usual cost and preferred vendor. Orders copy it, never link to it. */
class PurchasingItem extends Model
{
    protected function casts(): array
    {
        return ['cost_cents' => 'integer', 'active' => 'boolean'];
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class)->withTrashed();
    }
}
