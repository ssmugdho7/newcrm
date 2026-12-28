<?php

namespace App\Support;

use App\Enums\UserRole;
use App\Models\CrmSetting;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Parts of the CRM that stay off until a code is typed. The code's hash and the one administrator who may use it are
 * kept in the database (php artisan crm:module-code), never in this repository. Without them everything here stays locked.
 */
class ModuleLock
{
    public const MODULES = ['assistant', 'voice'];

    private const CODE = 'module_code';

    private const OPEN = 'open_modules';

    private const TRIES = 5;

    private const TRIES_A_DAY = 25;

    /** @return list<string> */
    public static function open(): array
    {
        return array_values(array_intersect(self::MODULES, (array) CrmSetting::read(self::OPEN, [])));
    }

    public static function isOpen(string $module): bool
    {
        return in_array($module, self::open(), true);
    }

    public static function mayChange(User $user): bool
    {
        $owner = CrmSetting::read(self::CODE)['owner'] ?? null;

        return $user->role === UserRole::Admin && $owner !== null && (int) $owner === (int) $user->id;
    }

    /** Phones begin with a capital letter, so capitals don't count. */
    public static function hash(string $code): string
    {
        return Hash::make(self::plain($code));
    }

    public static function setCode(string $hash, User $owner): void
    {
        CrmSetting::write(self::CODE, ['hash' => $hash, 'owner' => $owner->id], $owner->id);
    }

    /** The code is short, so there are only a few guesses. */
    public static function unlock(string $module, string $code, User $by): void
    {
        $limits = ["module-code:{$by->id}" => [self::TRIES, 900], 'module-code' => [self::TRIES_A_DAY, 86400]];
        foreach ($limits as $key => [$most]) {
            if (RateLimiter::tooManyAttempts($key, $most)) {
                throw ValidationException::withMessages(['code' => 'Too many wrong codes. Try again later.']);
            }
        }
        // Counted before the check, so guesses sent at the same moment count too.
        foreach ($limits as $key => [, $seconds]) {
            RateLimiter::hit($key, $seconds);
        }
        if (! Hash::check(self::plain($code), (string) (CrmSetting::read(self::CODE)['hash'] ?? ''))) {
            throw ValidationException::withMessages(['code' => 'That code is not right.']);
        }
        RateLimiter::clear("module-code:{$by->id}");
        RateLimiter::decrement('module-code', 86400);
        self::change($module, true, $by->id);
    }

    public static function lock(string $module, User $by): void
    {
        self::change($module, false, $by->id);
    }

    public static function change(string $module, bool $open, ?int $by): void
    {
        DB::transaction(function () use ($module, $open, $by): void {
            CrmSetting::query()->where('key', self::OPEN)->lockForUpdate()->first();
            $rest = array_diff(self::open(), [$module]);
            CrmSetting::write(self::OPEN, array_values($open ? [...$rest, $module] : $rest), $by);
        });
    }

    private static function plain(string $code): string
    {
        return Str::lower(trim($code));
    }
}
