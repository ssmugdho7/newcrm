<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/** A note on a lead: a RecordNote seen from the lead's page. (The old lead_notes table is only a backup.) */
#[Fillable(['body', 'contacted_at'])]
class LeadNote extends Model
{
    use SoftDeletes;

    protected $table = 'record_notes';

    protected static function booted(): void
    {
        static::addGlobalScope('lead', fn (Builder $query) => $query->where('record_notes.subject_type', 'lead'));
        static::creating(fn (self $note) => $note->subject_type = 'lead');
        static::saving(function (self $note): void {
            // Changed here as plain text, so the formatted version no longer says the same.
            if ($note->isDirty('body')) {
                $note->body_html = null;
                $note->edited_at = $note->exists ? now() : null;
            }
        });
    }

    protected function casts(): array
    {
        return ['contacted_at' => 'datetime', 'edited_at' => 'datetime', 'is_private' => 'boolean'];
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class, 'subject_id');
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }
}
