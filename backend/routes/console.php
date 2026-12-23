<?php

use App\Enums\UserRole;
use App\Http\Controllers\Api\V1\IntegrationController;
use App\Models\User;
use App\Support\ScheduleCatchUp;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schedule;

// Lets the Add-ons page say whether the server's every-minute cron job is running.
Schedule::call(fn () => Cache::forever(IntegrationController::HEARTBEAT, now()->getTimestamp()))->everyMinute()->name('crm-heartbeat');
// The server's cron may run less often than every minute (Bluehost shared hosting allows about every
// 15 minutes), so daily and every-few-minutes jobs catch up on the next run instead of needing an exact minute.
ScheduleCatchUp::daily(Schedule::command('sanctum:prune-expired --hours=24'), 'sanctum-prune', '00:00');
ScheduleCatchUp::daily(Schedule::command('crm:recurring-invoices')->withoutOverlapping(), 'recurring-invoices', '06:00');
ScheduleCatchUp::daily(Schedule::command('crm:recurring-expenses')->withoutOverlapping(), 'recurring-expenses', '05:45');
ScheduleCatchUp::daily(Schedule::command('crm:recurring-tasks')->withoutOverlapping(), 'recurring-tasks', '05:30');
Schedule::command('crm:send-reminders')->everyMinute()->withoutOverlapping();
Schedule::command('crm:fire-alarms')->everyMinute()->withoutOverlapping();
ScheduleCatchUp::daily(Schedule::command('crm:invoice-reminders')->withoutOverlapping(), 'invoice-reminders', '09:00', 'America/New_York');
ScheduleCatchUp::daily(Schedule::command('crm:contract-expiry')->withoutOverlapping(), 'contract-expiry', '08:30', 'America/New_York');
ScheduleCatchUp::daily(Schedule::command('crm:text-appointment-reminders')->withoutOverlapping(), 'appointment-texts', '10:00', 'America/New_York');
ScheduleCatchUp::daily(Schedule::command('crm:close-stale-tickets')->withoutOverlapping(), 'close-stale-tickets', '03:00');
ScheduleCatchUp::daily(Schedule::command('crm:check-integrations')->withoutOverlapping(), 'check-integrations', '08:00', 'America/New_York');
ScheduleCatchUp::every(Schedule::command('crm:sync-bank-feeds')->withoutOverlapping(30), 'sync-bank-feeds', 240);
ScheduleCatchUp::every(Schedule::command('crm:fetch-support-mail')->withoutOverlapping(10), 'fetch-support-mail', 5);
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
