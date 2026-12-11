<?php

namespace App\Models;

use App\Enums\UserRole;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A staff member's own calendar entry (legacy personal events). Shared ones show to all staff. */
class CalendarEvent extends Model
{
    protected $fillable = ['title', 'description', 'starts_at', 'ends_at', 'is_public', 'color'];

    protected function casts(): array
    {
        return ['starts_at' => 'immutable_datetime', 'ends_at' => 'immutable_datetime', 'is_public' => 'boolean'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** The viewer's own events and everyone's shared ones. */
    public function scopeVisibleTo(Builder $query, User $viewer): Builder
    {
        return $query->where(fn (Builder $q) => $q->where('user_id', $viewer->id)->orWhere('is_public', true));
    }

    public function editableBy(User $viewer): bool
    {
        return $viewer->id === $this->user_id || $viewer->role === UserRole::Admin;
    }

    /** @return array<string, mixed> */
    public function present(User $viewer): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
            'description' => $this->description,
            'starts_at' => $this->starts_at->toISOString(),
            'ends_at' => $this->ends_at?->toISOString(),
            'is_public' => $this->is_public,
            'color' => $this->color,
            'owner' => $this->user ? ['id' => $this->user->id, 'name' => $this->user->name] : null,
            'mine' => $this->user_id === $viewer->id,
            'can_edit' => $this->editableBy($viewer),
        ];
    }
}
