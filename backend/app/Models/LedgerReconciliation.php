<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** One bank or card statement matched against the ledger. Cleared lines point back to it. */
class LedgerReconciliation extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'statement_date' => 'immutable_date', 'finished_at' => 'immutable_datetime',
            'statement_balance_cents' => 'integer', 'opening_balance_cents' => 'integer', 'cleared_balance_cents' => 'integer',
        ];
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(LedgerAccount::class, 'ledger_account_id');
    }

    public function lines(): HasMany
    {
        return $this->hasMany(LedgerLine::class, 'reconciliation_id');
    }

    public function finisher(): BelongsTo
    {
        return $this->belongsTo(User::class, 'finished_by');
    }

    public function isFinished(): bool
    {
        return $this->status === 'finished';
    }
}
