<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One renewal of a contract: its dates and value before and after (legacy contract renewal history). */
class AgreementRenewal extends Model
{
    protected function casts(): array
    {
        return [
            'old_starts_on' => 'immutable_date', 'old_ends_on' => 'immutable_date', 'old_value_cents' => 'integer',
            'new_starts_on' => 'immutable_date', 'new_ends_on' => 'immutable_date', 'new_value_cents' => 'integer',
            'signature_kept' => 'boolean',
        ];
    }

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function renewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'renewed_by');
    }

    /** @return array<string, mixed> */
    public function present(): array
    {
        return [
            'id' => $this->id,
            'old_starts_on' => $this->old_starts_on?->toDateString(), 'old_ends_on' => $this->old_ends_on?->toDateString(), 'old_value_cents' => $this->old_value_cents,
            'new_starts_on' => $this->new_starts_on?->toDateString(), 'new_ends_on' => $this->new_ends_on?->toDateString(), 'new_value_cents' => $this->new_value_cents,
            'signature_kept' => $this->signature_kept,
            'by' => $this->renewer?->name,
            'created_at' => $this->created_at?->toISOString(),
        ];
    }
}
