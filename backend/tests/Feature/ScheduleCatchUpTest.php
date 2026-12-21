<?php

namespace Tests\Feature;

use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/** Bluehost runs `schedule:run` about every 15 minutes; daily and interval jobs must still run. */
class ScheduleCatchUpTest extends TestCase
{
    use RefreshDatabase;

    private function event(string $command): Event
    {
        $events = collect(app(Schedule::class)->events())->filter(fn (Event $event) => str_contains((string) $event->command, $command));
        $this->assertCount(1, $events, "One scheduled job runs {$command}");

        return $events->first();
    }

    private function runsNow(Event $event): bool
    {
        if (! $event->isDue(app()) || ! $event->filtersPass(app())) {
            return false;
        }
        $event->callBeforeCallbacks(app());

        return true;
    }

    public function test_a_daily_job_runs_on_the_first_tick_after_its_time_once_a_day(): void
    {
        $tasks = $this->event('crm:recurring-tasks');

        Carbon::setTestNow(Carbon::parse('2026-12-22 05:14:00', 'UTC'));
        $this->assertFalse($this->runsNow($tasks), 'Not before 05:30');

        Carbon::setTestNow(Carbon::parse('2026-12-22 05:47:00', 'UTC'));
        $this->assertTrue($this->runsNow($tasks), 'A tick 17 minutes late still runs it');

        Carbon::setTestNow(Carbon::parse('2026-12-22 06:03:00', 'UTC'));
        $this->assertFalse($this->runsNow($tasks), 'Only once a day');

        Carbon::setTestNow(Carbon::parse('2026-12-23 00:10:00', 'UTC'));
        $this->assertFalse($this->runsNow($tasks), 'The next day waits for 05:30 again');
        Carbon::setTestNow(Carbon::parse('2026-12-23 05:31:00', 'UTC'));
        $this->assertTrue($this->runsNow($tasks));
    }

    public function test_a_daily_job_follows_its_own_time_zone(): void
    {
        $texts = $this->event('crm:text-appointment-reminders');

        // 14:50 UTC is 09:50 in New York: not yet 10:00 there.
        Carbon::setTestNow(Carbon::parse('2026-12-22 14:50:00', 'UTC'));
        $this->assertFalse($this->runsNow($texts));
        Carbon::setTestNow(Carbon::parse('2026-12-22 15:06:00', 'UTC'));
        $this->assertTrue($this->runsNow($texts));
        Carbon::setTestNow(Carbon::parse('2026-12-23 04:30:00', 'UTC'));
        $this->assertFalse($this->runsNow($texts), 'Still Dec 22 in New York, already sent that day');
    }

    public function test_support_mail_is_fetched_every_tick_that_is_at_least_five_minutes_apart(): void
    {
        $mail = $this->event('crm:fetch-support-mail');

        Carbon::setTestNow(Carbon::parse('2026-12-22 10:03:00', 'UTC'));
        $this->assertTrue($this->runsNow($mail), 'Runs on a tick that is not a multiple of five');
        Carbon::setTestNow(Carbon::parse('2026-12-22 10:05:00', 'UTC'));
        $this->assertFalse($this->runsNow($mail), 'Not again two minutes later');
        Carbon::setTestNow(Carbon::parse('2026-12-22 10:08:00', 'UTC'));
        $this->assertTrue($this->runsNow($mail));
        Carbon::setTestNow(Carbon::parse('2026-12-22 10:24:00', 'UTC'));
        $this->assertTrue($this->runsNow($mail), 'And on the next 15-minute tick');
    }

    public function test_every_minute_jobs_run_on_every_tick(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-22 10:17:00', 'UTC'));
        foreach (['crm:send-reminders', 'crm:fire-alarms', 'queue:work'] as $command) {
            $this->assertTrue($this->runsNow($this->event($command)), $command);
        }
    }
}
