<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use App\Support\Repeats;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Expense extends Model
{
    use HasCrmTrash;
    use Repeats;

    /** Categories that orders, bills and the import put expenses in, so they always exist. */
    public const FIXED_CATEGORIES = ['materials', 'subcontractor', 'other'];

    /** Ledger account types an expense can be paid with. */
    public const PAID_WITH = ['credit_card', 'bank', 'cash'];

    /** How it was paid. */
    public const METHODS = ['card', 'bank_transfer', 'check', 'cash', 'other'];

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
            'tax_cents' => 'integer',
            'taxes' => 'array',
            'spent_on' => 'immutable_date',
            'next_repeat_on' => 'immutable_date',
            'billable' => 'boolean',
            'repeat_invoice' => 'boolean',
            'repeat_every' => 'integer', 'repeat_cycles' => 'integer', 'repeat_count' => 'integer',
        ];
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function paidFrom(): BelongsTo
    {
        return $this->belongsTo(LedgerAccount::class, 'paid_from_account_id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    /** The invoice that charged for it. */
    public function billedDocument(): BelongsTo
    {
        return $this->belongsTo(SalesDocument::class, 'billed_document_id');
    }

    /** Receipts and other attachments. */
    public function files(): HasMany
    {
        return $this->hasMany(CustomerFile::class);
    }

    /** The repeating expense that made this one. */
    public function recurringParent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'recurring_parent_id');
    }

    public function repeatsMade(): HasMany
    {
        return $this->hasMany(self::class, 'recurring_parent_id');
    }

    /** Not on an invoice yet. One that was withdrawn or deleted doesn't count. */
    #[Scope]
    protected function unbilled(Builder $query): void
    {
        $query->whereDoesntHave('billedDocument', fn (Builder $invoice) => $invoice->where('status', '!=', 'void'));
    }

    /** The invoice it is on now, or null when it can go on one. */
    public function invoice(): ?SalesDocument
    {
        return $this->billedDocument?->status === 'void' ? null : $this->billedDocument;
    }

    /** This cycle's copy. The original keeps the schedule. */
    public function createRepeat(CarbonImmutable $on): self
    {
        $copy = new self;
        $copy->forceFill($this->only(['category', 'title', 'vendor', 'amount_cents', 'tax_cents', 'taxes', 'billable', 'notes', 'reference', 'payment_method', 'customer_account_id', 'project_id',
            'paid_from_account_id', 'recorded_by']) + ['spent_on' => $on->toDateString(), 'recurring_parent_id' => $this->id])->save();

        return $copy;
    }
}
