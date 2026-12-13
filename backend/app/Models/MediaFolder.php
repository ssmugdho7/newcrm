<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A folder in the staff media library. Top-level folders say who may see everything inside them. */
class MediaFolder extends Model
{
    public const VISIBILITIES = ['private', 'team', 'public'];

    /** Folders inside folders, at most this deep (top level is 1). */
    public const MAX_DEPTH = 5;

    protected $fillable = ['name'];

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }
}
