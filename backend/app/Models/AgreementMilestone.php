<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A step of a contract, such as a deposit or the final inspection, with an optional date and amount. Staff only. */
class AgreementMilestone extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['due_on' => 'immutable_date', 'amount_cents' => 'integer', 'completed_at' => 'datetime', 'due_alerted_at' => 'datetime'];
    }

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function finisher(): BelongsTo
    {
        return $this->belongsTo(User::class, 'completed_by');
    }

    /** @return array<string, mixed> */
    public function present(): array
    {
        return [
            'id' => $this->id, 'name' => $this->name, 'due_on' => $this->due_on?->toDateString(), 'amount_cents' => $this->amount_cents, 'notes' => $this->notes,
            'completed_at' => $this->completed_at?->toISOString(), 'completed_by' => $this->finisher?->name,
        ];
    }
}
