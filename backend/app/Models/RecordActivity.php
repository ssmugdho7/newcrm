<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

/** Append-only history of a lead or a sales document, for the staff History panel. */
class RecordActivity extends Model
{
    public const UPDATED_AT = null;

    public const TYPES = ['lead', 'estimate', 'invoice', 'credit_note'];

    public const AUTOMATIC = 'Automatic';

    public const CUSTOMER = 'Customer';

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    /** Records an event. With no actor given, the signed-in person is the actor; with nobody signed in, $actorName says who (default "Automatic"). */
    public static function record(string $type, int $id, string $action, string $summary, ?User $actor = null, ?string $actorName = null): void
    {
        $actor ??= $actorName === null ? Auth::user() : null;
        $activity = new self;
        $activity->forceFill([
            'record_type' => $type,
            'record_id' => $id,
            'user_id' => $actor?->id,
            'actor_name' => $actor === null ? Str::limit($actorName ?? self::AUTOMATIC, 97) : null,
            'action' => $action,
            'summary' => Str::limit($summary, 297),
        ])->save();
    }

    public static function document(SalesDocument $document, string $action, string $summary, ?User $actor = null, ?string $actorName = null): void
    {
        self::record($document->kind, $document->id, $action, $summary, $actor, $actorName);
    }

    public static function money(int $cents): string
    {
        return ($cents < 0 ? '−' : '').'$'.number_format(abs($cents) / 100, 2);
    }

    public static function kindLabel(string $kind): string
    {
        return str_replace('_', ' ', $kind);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
