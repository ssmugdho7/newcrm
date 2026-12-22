<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A balanced journal entry. Entries with a source record (invoice, credit note, payment or
 * expense) are posted automatically and change only through that record.
 */
class LedgerEntry extends Model
{
    public const MANUAL = ['journal', 'transfer'];

    public const AUTOMATIC = ['invoice', 'credit_note', 'payment', 'expense'];

    /** Entries written by an accounting record of their own, such as a check or a sorted bank transaction. */
    public const RECORDS = ['check', 'bank'];

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['entry_date' => 'immutable_date'];
    }

    public function lines(): HasMany
    {
        return $this->hasMany(LedgerLine::class)->orderBy('position')->orderBy('id');
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** True when a line of this entry is part of a finished bank or card reconciliation. */
    public function isReconciled(): bool
    {
        return LedgerLine::query()->where('ledger_entry_id', $this->id)
            ->whereHas('reconciliation', fn ($query) => $query->where('status', 'finished'))->exists();
    }

    public function isManual(): bool
    {
        return in_array($this->source_type, self::MANUAL, true);
    }
}
