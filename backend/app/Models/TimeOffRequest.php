<?php

namespace App\Models;

use App\Support\Permissions;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['leave_type', 'subject', 'starts_at', 'ends_at', 'reason'])]
class TimeOffRequest extends Model
{
    /** Legacy types in use were medical, education, sick and personal. */
    public const TYPES = [
        'vacation' => 'Vacation', 'sick' => 'Sick', 'personal' => 'Personal', 'medical' => 'Medical appointment',
        'education' => 'Education or training', 'family' => 'Family', 'bereavement' => 'Bereavement', 'other' => 'Other',
    ];

    public const STATUSES = ['pending', 'approved', 'declined', 'cancelled'];

    protected function casts(): array
    {
        return ['starts_at' => 'immutable_datetime', 'ends_at' => 'immutable_datetime', 'reviewed_at' => 'immutable_datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    public function recipients(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'time_off_recipients')->orderBy('name');
    }

    /** Approvers see every request; others see their own and the ones they were told about. */
    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        if ($user->hasPermission(Permissions::TIME_OFF_APPROVE)) {
            return;
        }
        $query->where(fn (Builder $visible) => $visible->where('user_id', $user->id)
            ->orWhereHas('recipients', fn (Builder $recipient) => $recipient->whereKey($user->id)));
    }

    /** An approver may decide someone else's request; an administrator may also decide their own. */
    public function canBeDecidedBy(User $user): bool
    {
        return $this->status === 'pending' && $user->hasPermission(Permissions::TIME_OFF_APPROVE)
            && ($this->user_id !== $user->id || $user->isAdmin());
    }

    /** The requester can withdraw a pending request, or an approved one that hasn't started. */
    public function canBeCancelledBy(User $user): bool
    {
        return $this->user_id === $user->id
            && ($this->status === 'pending' || ($this->status === 'approved' && $this->starts_at->isFuture()));
    }
}
