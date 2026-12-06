<?php

namespace App\Models;

use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A book of training articles. Staff read it when it is open to everyone, when they are one of
 * its readers, or when they created it; training.manage sees every book. A book can also be
 * shown to customers, who then read its published customer articles in the portal.
 */
class TrainingBook extends Model
{
    protected $fillable = ['name', 'description', 'everyone', 'customer_visible', 'position', 'created_by', 'updated_by'];

    protected function casts(): array
    {
        return ['everyone' => 'boolean', 'customer_visible' => 'boolean', 'position' => 'integer'];
    }

    public function articles(): HasMany
    {
        return $this->hasMany(TrainingArticle::class);
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'training_book_members');
    }

    /** Books this person may open. */
    public function scopeReadableBy(Builder $query, User $user): Builder
    {
        if (! $user->isStaff()) {
            return $query->where('customer_visible', true);
        }
        if ($user->hasPermission(Permissions::TRAINING_MANAGE)) {
            return $query;
        }

        return $query->where(fn (Builder $inner) => $inner->where('everyone', true)
            ->orWhere('created_by', $user->id)
            ->orWhereHas('members', fn (Builder $members) => $members->whereKey($user->id)));
    }
}
