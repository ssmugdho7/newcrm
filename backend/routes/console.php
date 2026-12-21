<?php

use App\Enums\UserRole;
use App\Http\Controllers\Api\V1\IntegrationController;
use App\Models\User;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schedule;

// Bluehost may run the cron job less often than every minute (every 16 minutes since December 2026). Daily jobs
// must start on the hour, which every */N cron hits: a job at 05:30 would never run (ScheduleTest checks this).

// Lets the Add-ons page say whether the server's cron job is running.
Schedule::call(fn () => Cache::forever(IntegrationController::HEARTBEAT, now()->getTimestamp()))->everyMinute()->name('crm-heartbeat');
Schedule::command('sanctum:prune-expired --hours=24')->daily();
Schedule::command('crm:recurring-invoices')->dailyAt('06:00')->withoutOverlapping();
Schedule::command('crm:recurring-tasks')->dailyAt('05:00')->withoutOverlapping();
Schedule::command('crm:send-reminders')->everyMinute()->withoutOverlapping();
Schedule::command('crm:fire-alarms')->everyMinute()->withoutOverlapping();
Schedule::command('crm:invoice-reminders')->dailyAt('09:00')->withoutOverlapping();
Schedule::command('crm:text-appointment-reminders')->dailyAt('10:00')->timezone('America/New_York')->withoutOverlapping();
Schedule::command('crm:close-stale-tickets')->dailyAt('03:00')->withoutOverlapping();
Schedule::command('crm:check-integrations')->dailyAt('08:00')->timezone('America/New_York')->withoutOverlapping();
// On every cron run, but at most about every five minutes when the cron runs each minute.
Schedule::command('crm:fetch-support-mail')->everyMinute()->withoutOverlapping(10)
    ->when(fn (): bool => Cache::add('crm:support-mail-checked', true, now()->addSeconds(270)));
// Sends queued email (QUEUE_CONNECTION=database) from the same every-minute cron, without a long-running worker.
Schedule::command('queue:work --stop-when-empty --max-time=50 --tries=3')->everyMinute()->withoutOverlapping();

Artisan::command('crm:create-admin {email} {--name=CRM Administrator}', function (): int {
    $email = strtolower(trim($this->argument('email')));
    if (! filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
        $this->error('Enter a valid email address.');

        return 1;
    }
    if (User::where('email', $email)->exists()) {
        $this->error('An account already uses this email address.');

        return 1;
    }

    $password = $this->secret('New admin password (at least 16 characters)');
    $repeat = $this->secret('Confirm password');
    if (! is_string($password) || strlen($password) < 16 || strlen($password) > 72 || $password !== $repeat) {
        $this->error('The password must be 16 to 72 bytes and both entries must match.');

        return 1;
    }

    $user = new User([
        'name' => trim($this->option('name')),
        'email' => $email,
        'password' => $password,
    ]);
    $user->role = UserRole::Admin;
    $user->save();
    $this->info('Administrator account created.');

    return 0;
})->purpose('Create a CRM administrator using an operator-provided password');
