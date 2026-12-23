<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TimeEntry extends Model
{
    use HasCrmTrash;

    /** A forgotten timer never books more than one working day. */
    public const MAX_MINUTES = 16 * 60;

    protected function casts(): array
    {
        return ['started_at' => 'datetime', 'ended_at' => 'datetime', 'minutes' => 'integer'];
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(Task::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function isRunning(): bool
    {
        return $this->ended_at === null;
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
