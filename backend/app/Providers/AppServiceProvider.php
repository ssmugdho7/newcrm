<?php

namespace App\Providers;

use App\Enums\UserRole;
use App\Models\Expense;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\User;
use App\Support\Ledger\LedgerPosting;
use App\Support\Permissions;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        Gate::define('manage-crm', fn (User $user): bool => $user->role === UserRole::Admin);
        Gate::define('view-staff-directory', fn (User $user): bool => $user->isStaff());

        foreach (Permissions::keys() as $permission) {
            Gate::define($permission, fn (User $user): bool => $user->hasPermission($permission));
        }

        // Invoices, credit notes, payments and expenses keep their accounting entries in step.
        foreach ([SalesDocument::class, SalesPayment::class, Expense::class] as $model) {
            $model::saved(fn ($record) => LedgerPosting::sync($record));
            $model::deleted(fn ($record) => LedgerPosting::sync($record));
            $model::restored(fn ($record) => LedgerPosting::sync($record));
        }

        // Choosing a customer account is needed to sell to it, deliver for it or manage it.
        Gate::define('pick-customers', fn (User $user): bool => $user->hasPermission(Permissions::CUSTOMERS_MANAGE)
            || $user->hasPermission(Permissions::SALES_MANAGE)
            || $user->hasPermission(Permissions::PROJECTS_MANAGE)
            || $user->hasPermission(Permissions::FILES_MANAGE));

        // Public lead forms: a visitor can send a few per minute; one form takes at most 120 an hour.
        RateLimiter::for('crm-job-application', fn (Request $request): array => [
            Limit::perMinute(3)->by('ip:'.$request->ip()),
            Limit::perHour(60)->by('job-applications'),
        ]);
        RateLimiter::for('crm-vendor-application', fn (Request $request): array => [
            Limit::perMinute(5)->by('ip:'.$request->ip()),
            Limit::perHour(60)->by('vendor-applications'),
        ]);
        RateLimiter::for('crm-booking', fn (Request $request): array => [
            Limit::perMinute(5)->by('ip:'.$request->ip()),
            Limit::perHour(60)->by('bookings'),
        ]);
        // The public solar calculator calls two paid Google APIs per estimate.
        RateLimiter::for('crm-solar', fn (Request $request): array => [
            Limit::perMinute(3)->by('ip:'.$request->ip()),
            Limit::perHour(15)->by('ip-hour:'.$request->ip()),
            Limit::perHour(60)->by('solar-estimates'),
        ]);
        // Customer sign-up: a few tries per visitor, and a ceiling on new accounts an hour across the site.
        RateLimiter::for('crm-signup', fn (Request $request): array => [
            Limit::perMinute(5)->by('ip:'.$request->ip()),
            Limit::perHour(20)->by('ip-hour:'.$request->ip()),
            Limit::perHour(60)->by('customer-signups'),
        ]);
        RateLimiter::for('crm-lead-form', fn (Request $request): array => [
            Limit::perMinute(5)->by('ip:'.$request->ip()),
            Limit::perHour(120)->by('form:'.$request->route('key')),
        ]);

        RateLimiter::for('crm-password', function (Request $request): array {
            $email = $request->input('email');
            $key = is_string($email) ? Str::lower(trim($email)) : '';
            // Signed-in password and two-step changes are limited per account, not shared by everyone.
            if ($request->user() !== null) {
                return [Limit::perMinute(30)->by('ip:'.$request->ip()), Limit::perMinute(6)->by('user:'.$request->user()->getKey())];
            }

            return [
                Limit::perMinute(30)->by('ip:'.$request->ip()),
                Limit::perMinute(3)->by('email:'.hash('sha256', $key)),
            ];
        });

        // The second sign-in step and Google sign-in. Each account also allows only 5 wrong codes per 5 minutes.
        RateLimiter::for('crm-two-factor', fn (Request $request): Limit => Limit::perMinute(30)->by('ip:'.$request->ip()));

        RateLimiter::for('crm-login', function (Request $request): array {
            $email = $request->input('email');
            $key = is_string($email) ? Str::lower(trim($email)) : '';

            return [
                Limit::perMinute(120)->by('ip:'.$request->ip()),
                Limit::perMinute(8)->by('email:'.hash('sha256', $key)),
            ];
        });
    }
}
