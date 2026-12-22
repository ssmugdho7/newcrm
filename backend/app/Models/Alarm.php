<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A repeating alarm at a time of day on chosen weekdays (ISO 1 = Monday … 7 = Sunday), in the
 * owner's chosen time zone. next_fire_at is always the next ring in UTC, or null when inactive.
 */
class Alarm extends Model
{
    public const SOUNDS = ['chime', 'bell', 'beep', 'none', 'custom'];

    public const DEFAULT_SOUND = 'chime';

    public const AUDIO_TYPES = ['mp3' => 'audio/mpeg', 'wav' => 'audio/wav', 'm4a' => 'audio/mp4', 'ogg' => 'audio/ogg'];

    /** How long a fired alarm keeps ringing in open CRM pages until it is dismissed. */
    public const RING_MINUTES = 30;

    protected $guarded = ['id', 'user_id', 'legacy_id', 'audio_path', 'audio_name'];

    protected function casts(): array
    {
        return [
            'days' => 'array',
            'email' => 'boolean',
            'active' => 'boolean',
            'next_fire_at' => 'datetime',
            'last_fired_at' => 'datetime',
            'dismissed_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(Task::class);
    }

    /** The first ring strictly after $after, or null if the alarm can't ring. */
    public function nextAfter(CarbonInterface $after): ?CarbonImmutable
    {
        $days = array_map('intval', (array) $this->days);
        if (! $this->active || $days === [] || ! preg_match('/^([01]\d|2[0-3]):([0-5]\d)$/', (string) $this->time, $parts)) {
            return null;
        }
        $local = CarbonImmutable::instance($after)->setTimezone($this->timezone);
        for ($offset = 0; $offset <= 7; $offset++) {
            $candidate = $local->startOfDay()->addDays($offset)->setTime((int) $parts[1], (int) $parts[2]);
            if ($candidate->greaterThan($after) && in_array($candidate->isoWeekday(), $days, true)) {
                return $candidate->utc();
            }
        }

        return null;
    }

    public function schedule(?CarbonInterface $after = null): void
    {
        $this->next_fire_at = $this->nextAfter($after ?? now());
    }

    /** The sound the ringing card plays: an uploaded one only when it is still there. */
    public function soundToPlay(): string
    {
        return $this->sound === 'custom' && $this->audio_path === null ? 'chime' : $this->sound;
    }

    /**
     * The owner's alarms ringing now, for the card in open CRM pages (sent with the bell feed).
     *
     * @return list<array<string, mixed>>
     */
    public static function ringingFor(User $user): array
    {
        return self::query()->where('user_id', $user->id)->where('last_fired_at', '>', now()->subMinutes(self::RING_MINUTES))
            ->with('task:id,name')->orderBy('last_fired_at')->get()->filter(fn (self $alarm): bool => $alarm->ringing())
            ->map(fn (self $alarm): array => [
                'id' => $alarm->id, 'title' => $alarm->title, 'note' => $alarm->note, 'sound' => $alarm->soundToPlay(),
                'task' => $alarm->task ? ['id' => $alarm->task->id, 'name' => $alarm->task->name] : null,
                'last_fired_at' => $alarm->last_fired_at->toISOString(),
            ])->values()->all();
    }

    /** Fired within the ring window and not dismissed since. */
    public function ringing(): bool
    {
        return $this->last_fired_at !== null && $this->last_fired_at->greaterThan(now()->subMinutes(self::RING_MINUTES))
            && ($this->dismissed_at === null || $this->dismissed_at->lessThan($this->last_fired_at));
    }
}
