<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CallLog extends Model
{
    use HasCrmTrash;

    public const SUBJECTS = ['lead', 'customer'];

    public const DIRECTIONS = ['outbound', 'inbound'];

    public const OUTCOMES = ['answered', 'voicemail', 'no_answer', 'busy', 'wrong_number'];

    protected function casts(): array
    {
        return ['called_at' => 'datetime', 'duration_minutes' => 'integer'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
