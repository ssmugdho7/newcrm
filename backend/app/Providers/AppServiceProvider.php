<?php

namespace App\Providers;

use App\Enums\UserRole;
use App\Models\User;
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
