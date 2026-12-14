<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LedgerLine extends Model
{
    public $timestamps = false;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['debit_cents' => 'integer', 'credit_cents' => 'integer', 'position' => 'integer', 'reconciliation_id' => 'integer'];
    }

    public function entry(): BelongsTo
    {
        return $this->belongsTo(LedgerEntry::class, 'ledger_entry_id');
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(LedgerAccount::class, 'ledger_account_id');
    }

    public function reconciliation(): BelongsTo
    {
        return $this->belongsTo(LedgerReconciliation::class, 'reconciliation_id');
    }
}
