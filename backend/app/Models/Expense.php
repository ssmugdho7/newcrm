<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Expense extends Model
{
    use HasCrmTrash;

    public const CATEGORIES = ['materials', 'labor', 'subcontractor', 'equipment', 'permits', 'vehicle', 'travel', 'office', 'marketing', 'software', 'other'];

    /** Ledger account types an expense can be paid with. */
    public const PAID_WITH = ['credit_card', 'bank', 'cash'];

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
            'spent_on' => 'immutable_date',
            'billable' => 'boolean',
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

    /** Not on an invoice yet. One that was withdrawn or deleted doesn't count. */
    #[Scope]
    protected function unbilled(Builder $query): void
    {
        $query->whereDoesntHave('billedDocument', fn (Builder $invoice) => $invoice->where('status', '!=', 'void'));
    }
}
