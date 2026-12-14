<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * A check written from a bank account. An issued check posts one journal entry (source "check"):
 * a debit to each account it pays for and a credit to the bank. Voiding takes the entry away and
 * keeps the check, so every number stays accounted for.
 */
class LedgerCheck extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'check_date' => 'immutable_date', 'lines' => 'array', 'amount_cents' => 'integer', 'check_number' => 'integer',
            'voided_at' => 'immutable_datetime',
        ];
    }

    public function bank(): BelongsTo
    {
        return $this->belongsTo(LedgerAccount::class, 'ledger_account_id');
    }

    public function vendor(): BelongsTo
    {
        return $this->belongsTo(Vendor::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function entry(): HasOne
    {
        return $this->hasOne(LedgerEntry::class, 'source_id')->where('source_type', 'check');
    }

    public function isVoid(): bool
    {
        return $this->status === 'void';
    }
}
