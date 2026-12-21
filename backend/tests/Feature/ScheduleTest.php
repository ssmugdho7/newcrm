<?php

namespace Tests\Feature;

use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Carbon;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** The host may run the cron job less often than every minute, so every job must still get its turn. */
class ScheduleTest extends TestCase
{
    /** @return array<string, array{int}> */
    public static function cronSteps(): array
    {
        return ['every minute' => [1], 'every 15 minutes' => [15], 'every 16 minutes' => [16], 'every 23 minutes' => [23]];
    }

    #[DataProvider('cronSteps')]
    public function test_every_daily_job_runs_once_a_day_however_often_the_cron_runs(int $step): void
    {
        $daily = array_filter($this->events(), fn (Event $event): bool => ! str_starts_with($event->expression, '*'));
        $this->assertCount(7, $daily);
        // A winter day and a summer day, for the jobs on New York time.
        foreach (['2027-01-12', '2027-07-13'] as $day) {
            $runs = array_fill_keys(array_keys($daily), 0);
            foreach (range(0, 23) as $hour) {
                foreach (range(0, 59, $step) as $minute) {
                    $this->travelTo(Carbon::parse($day)->setTime($hour, $minute));
                    foreach ($daily as $key => $event) {
                        $runs[$key] += (int) $event->isDue($this->app);
                    }
                }
            }
            foreach ($runs as $key => $count) {
                $this->assertSame(1, $count, "{$daily[$key]->command} on {$day}");
            }
        }
    }

    public function test_support_mail_is_checked_on_every_slow_cron_run_and_every_five_minutes_on_a_fast_one(): void
    {
        $mail = collect($this->events())->sole(fn (Event $event): bool => str_contains((string) $event->command, 'crm:fetch-support-mail'));
        $checks = function (string $from, int $step) use ($mail): array {
            $minutes = [];
            foreach (range(0, 59, $step) as $minute) {
                $this->travelTo(Carbon::parse($from)->addMinutes($minute));
                if ($mail->isDue($this->app) && $mail->filtersPass($this->app)) {
                    $minutes[] = $minute;
                }
            }

            return $minutes;
        };
        $this->assertSame([0, 16, 32, 48], $checks('2027-01-12 10:00:00', 16));
        $this->assertSame(range(0, 55, 5), $checks('2027-01-12 12:00:00', 1));
    }

    /** @return array<int, Event> */
    private function events(): array
    {
        $this->artisan('schedule:list')->assertSuccessful();

        return $this->app->make(Schedule::class)->events();
    }
}
