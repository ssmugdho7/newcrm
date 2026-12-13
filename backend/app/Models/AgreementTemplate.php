<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Reusable text for a contract or a proposal. Staff view, edit and insert it into a draft. */
class AgreementTemplate extends Model
{
    protected $fillable = ['kind', 'name', 'content', 'content_format'];

    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
