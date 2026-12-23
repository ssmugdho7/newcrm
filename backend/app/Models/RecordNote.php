<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/**
 * A staff note on a customer, a project, a contract or proposal, a support ticket or a team member, or a personal note (subject "personal",
 * subject_id = its owner), which only its owner sees. Never shown to customers.
 */
class RecordNote extends Model
{
    use HasCrmTrash;

    public const SUBJECTS = ['customer', 'project', 'agreement', 'sales_document', 'ticket', 'staff', 'personal'];

    protected function casts(): array
    {
        return ['is_private' => 'boolean', 'is_pinned' => 'boolean', 'edited_at' => 'datetime'];
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /** A private note exists only for the person who wrote it, administrators included. */
    #[Scope]
    protected function readableBy(Builder $query, User $user): void
    {
        $query->where(fn (Builder $scope) => $scope->where('is_private', false)->orWhere('user_id', $user->id));
    }

    /** Name in the Trash list, which administrators read, so a private note shows no content. */
    public function getTrashTitleAttribute(): string
    {
        return $this->is_private ? 'Private note' : ($this->title ?? Str::limit(Str::squish($this->body), 80));
    }
}
