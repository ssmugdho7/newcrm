<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One item on a staff member's own to-do list. Nobody else sees it, administrators included. */
#[Fillable(['body'])]
class Todo extends Model
{
    public const STATUSES = ['todo' => 'To do', 'doing' => 'In progress', 'done' => 'Done'];

    protected function casts(): array
    {
        return ['position' => 'integer', 'done_at' => 'immutable_datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Moves the item into a column, stamping or clearing when it was finished. */
    public function moveTo(string $status): void
    {
        if ($status === 'done' && $this->status !== 'done') {
            $this->done_at = now();
        } elseif ($status !== 'done') {
            $this->done_at = null;
        }
        $this->status = $status;
    }

    /** @return array<string, mixed> */
    public function present(): array
    {
        return ['id' => $this->id, 'body' => $this->body, 'status' => $this->status, 'position' => $this->position,
            'done_at' => $this->done_at?->toISOString(), 'created_at' => $this->created_at?->toISOString()];
    }
}
