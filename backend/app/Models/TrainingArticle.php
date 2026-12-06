<?php

namespace App\Models;

use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A training article. The body is HTML cleaned by SafeHtml on every save and import. Drafts
 * (published = false) are only seen by training.manage; customers only see published articles
 * marked for customers, in books shown to customers.
 */
class TrainingArticle extends Model
{
    protected $fillable = ['training_book_id', 'title', 'summary', 'body', 'for_customers', 'published', 'views', 'position', 'created_by', 'updated_by'];

    protected function casts(): array
    {
        return ['for_customers' => 'boolean', 'published' => 'boolean', 'views' => 'integer', 'position' => 'integer'];
    }

    public function book(): BelongsTo
    {
        return $this->belongsTo(TrainingBook::class, 'training_book_id');
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** Articles this person may read. */
    public function scopeReadableBy(Builder $query, User $user): Builder
    {
        $query->whereHas('book', fn (Builder $book) => $book->readableBy($user));
        if (! $user->isStaff()) {
            return $query->where('published', true)->where('for_customers', true);
        }

        return $user->hasPermission(Permissions::TRAINING_MANAGE) ? $query : $query->where('published', true);
    }
}
