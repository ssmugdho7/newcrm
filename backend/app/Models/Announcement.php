<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * A notice shown on the staff dashboard, the customer portal, or both, until each person dismisses it.
 * The message is HTML cleaned by SafeHtml on every save and import.
 */
class Announcement extends Model
{
    protected $fillable = ['name', 'message', 'show_to_staff', 'show_to_customers', 'show_author', 'author_name', 'created_by'];

    protected function casts(): array
    {
        return ['show_to_staff' => 'boolean', 'show_to_customers' => 'boolean', 'show_author' => 'boolean'];
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function dismissedBy(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'announcement_dismissals')->withPivot('created_at');
    }

    /** Announcements meant for this person: staff (administrators included) or customer contacts. */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return $query->where($user->isStaff() ? 'show_to_staff' : 'show_to_customers', true);
    }
}
