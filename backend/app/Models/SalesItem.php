<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A price list item. Adding it to an estimate or invoice copies its text and price into a new line,
 * so changing or deleting the item never changes documents that already used it.
 */
class SalesItem extends Model
{
    protected $fillable = ['sales_item_group_id', 'description', 'long_description', 'unit', 'rate_cents', 'active', 'created_by'];

    protected function casts(): array
    {
        return ['active' => 'boolean', 'rate_cents' => 'integer'];
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(SalesItemGroup::class, 'sales_item_group_id');
    }
}
