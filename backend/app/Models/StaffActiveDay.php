<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Seconds one staff member was active in the CRM on one business day, and how often they went idle. */
class StaffActiveDay extends Model
{
    public $timestamps = false;

    protected function casts(): array
    {
        return ['active_seconds' => 'integer', 'idle_count' => 'integer', 'is_active' => 'boolean', 'last_seen_at' => 'immutable_datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
