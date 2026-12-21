<?php

namespace App\Support;

use Illuminate\Console\Scheduling\Event;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;

/**
 * Keeps scheduled jobs on time when the server's cron runs less often than every minute.
 *
 * Bluehost shared hosting runs `schedule:run` about every 15 minutes, so Laravel's `dailyAt('05:30')`
 * (due only in the exact minute 05:30) would almost never run, and `everyFiveMinutes()` would run only
 * when a tick happens to land on a multiple of five. These helpers check on every tick instead: a daily
 * job runs on the first tick at or after its time each day, and an interval job runs on the first tick
 * once its interval has passed. The last run is remembered in the cache.
 */
final class ScheduleCatchUp
{
    private const PREFIX = 'crm:schedule-last-run:';

    /** Runs the job once a day, on the first scheduler tick at or after $time (HH:MM) in $timezone. */
    public static function daily(Event $event, string $key, string $time, ?string $timezone = null): Event
    {
        $timezone ??= (string) config('app.timezone');

        return $event->everyMinute()
            ->when(fn (): bool => self::dailyDue($key, $time, $timezone))
            ->before(fn () => self::markDaily($key, $timezone));
    }

    /** Runs the job on the first scheduler tick once at least $minutes have passed since its last run. */
    public static function every(Event $event, string $key, int $minutes): Event
    {
        return $event->everyMinute()
            ->when(fn (): bool => self::intervalDue($key, $minutes))
            ->before(fn () => Cache::forever(self::PREFIX.$key, now()->getTimestamp()));
    }

    public static function dailyDue(string $key, string $time, string $timezone): bool
    {
        $now = Carbon::now($timezone);

        return $now->format('H:i') >= $time && Cache::get(self::PREFIX.$key) !== $now->toDateString();
    }

    public static function markDaily(string $key, string $timezone): void
    {
        Cache::forever(self::PREFIX.$key, Carbon::now($timezone)->toDateString());
    }

    public static function intervalDue(string $key, int $minutes): bool
    {
        $last = Cache::get(self::PREFIX.$key);

        // 30 seconds of slack, so a job meant for every 5 minutes isn't skipped when a tick starts a little early.
        return ! is_int($last) || $last <= now()->getTimestamp() - ($minutes * 60) + 30;
    }
}
