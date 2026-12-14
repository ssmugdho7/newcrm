<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A plan for one financial year: twelve monthly amounts per income or expense account. */
class LedgerBudget extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['year_start' => 'immutable_date'];
    }

    public function lines(): HasMany
    {
        return $this->hasMany(LedgerBudgetLine::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
