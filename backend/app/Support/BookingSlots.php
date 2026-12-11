<?php

namespace App\Support;

use App\Models\Appointment;
use App\Models\BookingHour;
use App\Models\BookingPageSettings;
use App\Models\BookingService;
use App\Models\User;
use Carbon\CarbonImmutable;

/**
 * Free start times on the booking page. Times are offered every 30 minutes in
 * the business time zone: the first one is opening time plus the service's
 * buffer before, and the visit with both buffers must end by closing time.
 * A time is taken when the staff member has a requested or scheduled
 * appointment that overlaps it, buffers included. Unlike the legacy page,
 * the same check runs again when the booking is sent.
 */
class BookingSlots
{
    public const ZONE = 'America/New_York';

    public const STEP_MINUTES = 30;

    public function __construct(private readonly BookingPageSettings $settings) {}

    /**
     * Every free start time from today through the last bookable day, by local date.
     *
     * @return array<string, list<CarbonImmutable>> keyed Y-m-d, starts in UTC
     */
    public function availability(BookingService $service, User $staff): array
    {
        $today = CarbonImmutable::now(self::ZONE)->startOfDay();
        $last = $today->addDays(max(0, $this->settings->days_ahead));
        $hours = $this->hours($staff);
        $busy = Appointment::query()->whereIn('status', ['requested', 'scheduled'])
            ->whereHas('attendees', fn ($attendee) => $attendee->whereKey($staff->id))
            ->where('starts_at', '<', $last->addDay()->utc())->where('ends_at', '>', $today->utc())
            ->get(['starts_at', 'ends_at'])->map(fn (Appointment $a): array => [$a->starts_at, $a->ends_at])->all();

        $days = [];
        for ($day = $today; $day->lessThanOrEqualTo($last); $day = $day->addDay()) {
            $slots = $this->startsOn($service, $day, $hours[$day->isoWeekday()] ?? null, $busy);
            if ($slots !== []) {
                $days[$day->format('Y-m-d')] = $slots;
            }
        }

        return $days;
    }

    /** Whether this exact start time is still free. */
    public function isFree(BookingService $service, User $staff, CarbonImmutable $start): bool
    {
        $local = $start->setTimezone(self::ZONE);
        $slots = $this->availability($service, $staff)[$local->format('Y-m-d')] ?? [];

        return collect($slots)->contains(fn (CarbonImmutable $slot): bool => $slot->equalTo($start));
    }

    /**
     * @param  array{0: string, 1: string}|null  $hours
     * @param  list<array{0: \DateTimeInterface, 1: \DateTimeInterface}>  $busy
     * @return list<CarbonImmutable>
     */
    private function startsOn(BookingService $service, CarbonImmutable $day, ?array $hours, array $busy): array
    {
        if ($hours === null || in_array($day->format('Y-m-d'), $this->settings->blocked_days ?? [], true)) {
            return [];
        }
        [$opens, $closes] = array_map(fn (string $time): CarbonImmutable => CarbonImmutable::createFromFormat('Y-m-d H:i', $day->format('Y-m-d').' '.$time, self::ZONE), $hours);
        $earliest = CarbonImmutable::now()->addHours($this->settings->min_notice_hours);
        $slots = [];
        for ($start = $opens->addMinutes($service->buffer_before); $start->addMinutes($service->duration_minutes + $service->buffer_after)->lessThanOrEqualTo($closes); $start = $start->addMinutes(self::STEP_MINUTES)) {
            if ($start->lessThan($earliest)) {
                continue;
            }
            $from = $start->subMinutes($service->buffer_before);
            $to = $start->addMinutes($service->duration_minutes + $service->buffer_after);
            $taken = collect($busy)->contains(fn (array $visit): bool => $from->lessThan($visit[1]) && $to->greaterThan($visit[0]));
            if (! $taken) {
                $slots[] = $start->utc();
            }
        }

        return $slots;
    }

    /**
     * Opening and closing time for each weekday the staff member works: their own day when set, otherwise the company's.
     *
     * @return array<int, array{0: string, 1: string}>
     */
    private function hours(User $staff): array
    {
        $rows = BookingHour::query()->where(fn ($query) => $query->whereNull('user_id')->orWhere('user_id', $staff->id))->get();
        $result = [];
        foreach (range(1, 7) as $weekday) {
            $row = $rows->first(fn (BookingHour $hour): bool => $hour->user_id === $staff->id && $hour->weekday === $weekday)
                ?? $rows->first(fn (BookingHour $hour): bool => $hour->user_id === null && $hour->weekday === $weekday);
            if ($row !== null && $row->is_open && $row->opens_at < $row->closes_at) {
                $result[$weekday] = [$row->opens_at, $row->closes_at];
            }
        }

        return $result;
    }
}
