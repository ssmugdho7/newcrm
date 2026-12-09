<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A crew member's "on my way", "arrived" or "done" update on a visit. Append-only. */
class AppointmentUpdate extends Model
{
    public const UPDATED_AT = null;

    public const KINDS = ['on_the_way', 'arrived', 'finished'];

    protected function casts(): array
    {
        return ['created_at' => 'datetime', 'eta_minutes' => 'integer', 'emailed' => 'integer'];
    }

    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function sentence(): string
    {
        $name = $this->user?->name ?? 'The crew';

        return match ($this->kind) {
            'on_the_way' => "{$name} is on the way".($this->eta_minutes ? ", about {$this->eta_minutes} minutes out" : ''),
            'arrived' => "{$name} arrived",
            default => "{$name} finished the job",
        };
    }
}
