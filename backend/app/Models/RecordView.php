<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One time a customer opened a published document, from its emailed link or the portal. */
class RecordView extends Model
{
    public const SALES = ['estimate', 'invoice', 'credit_note'];

    public const TYPES = [...self::SALES, ...Agreement::KINDS];

    public $timestamps = false;

    protected function casts(): array
    {
        return ['viewed_at' => 'immutable_datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
