<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One text to or from a customer's phone, sent through Twilio. */
class TextMessage extends Model
{
    public const DIRECTIONS = ['outbound', 'inbound'];

    /** Twilio's message statuses we keep, plus 'received' for inbound texts. */
    public const FAILED = ['failed', 'undelivered'];

    protected function casts(): array
    {
        return ['read_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
