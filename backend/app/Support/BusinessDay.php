<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * "Today" for dates people read on paper: issue dates, due dates, payments and expenses.
 *
 * The app clock is UTC, where the next day starts at 7 or 8 PM in New York. The business works on New York
 * time, so its day must come from there. Date columns are read back as midnight UTC, so today() is midnight
 * UTC of the New York date and can be compared with them directly.
 */
final class BusinessDay
{
    public const ZONE = 'America/New_York';

    public static function today(): CarbonImmutable
    {
        return CarbonImmutable::parse(self::date());
    }

    public static function date(): string
    {
        return CarbonImmutable::now(self::ZONE)->toDateString();
    }

    /** True once the whole day has gone by. A date is not "past" on the day itself. */
    public static function hasPassed(?CarbonInterface $day): bool
    {
        return $day !== null && $day->toDateString() < self::date();
    }
}
