<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * One line of a bank or card statement. It stays in "review" until someone matches it to entries
 * already in the books, adds it to the books, or leaves it out.
 */
class BankTransaction extends Model
{
    public const STATUSES = ['review', 'matched', 'added', 'excluded'];

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'posted_on' => 'immutable_date', 'amount_cents' => 'integer', 'check_number' => 'integer', 'stale' => 'boolean',
            'bank_change' => 'array', 'sorted_at' => 'immutable_datetime', 'category_account_id' => 'integer', 'bank_feed_id' => 'integer',
        ];
    }

    public function feed(): BelongsTo
    {
        return $this->belongsTo(BankFeed::class, 'bank_feed_id');
    }

    public function matches(): HasMany
    {
        return $this->hasMany(BankMatch::class);
    }

    public function categoryAccount(): BelongsTo
    {
        return $this->belongsTo(LedgerAccount::class, 'category_account_id');
    }

    public function sorter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sorted_by');
    }

    public function isSorted(): bool
    {
        return in_array($this->status, ['matched', 'added'], true);
    }
}
