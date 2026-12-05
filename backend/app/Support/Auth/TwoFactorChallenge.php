<?php

namespace App\Support\Auth;

use App\Models\User;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;

/**
 * The short-lived, encrypted proof that someone entered the right password and now owes a code.
 * It is bound to the account and its current password, so a password change voids it.
 */
final class TwoFactorChallenge
{
    public const TTL_SECONDS = 300;

    public const RECOVERY_CODES = 8;

    public static function issue(User $user, bool $remember): string
    {
        return Crypt::encryptString(json_encode([
            'purpose' => 'two-factor', 'user' => $user->id, 'remember' => $remember,
            'expires' => now()->getTimestamp() + self::TTL_SECONDS, 'password' => self::fingerprint($user),
        ], JSON_THROW_ON_ERROR));
    }

    /** @return array{0: User, 1: bool}|null */
    public static function resolve(string $challenge): ?array
    {
        try {
            $data = json_decode(Crypt::decryptString($challenge), true, 4, JSON_THROW_ON_ERROR);
        } catch (DecryptException|\JsonException) {
            return null;
        }
        if (! is_array($data) || ($data['purpose'] ?? null) !== 'two-factor' || (int) ($data['expires'] ?? 0) < now()->getTimestamp()) {
            return null;
        }
        $user = User::query()->find((int) ($data['user'] ?? 0));
        if ($user === null || $user->isDisabled() || ! $user->hasTwoFactor()
            || ! hash_equals(self::fingerprint($user), (string) ($data['password'] ?? ''))) {
            return null;
        }

        return [$user, (bool) ($data['remember'] ?? false)];
    }

    /** Checks an app code (never the same 30-second code twice) or uses up one recovery code. */
    public static function accept(User $user, ?string $code, ?string $recoveryCode): bool
    {
        if ($code !== null && $code !== '') {
            $step = Totp::verify((string) $user->two_factor_secret, $code, $user->two_factor_last_step);
            if ($step === null) {
                return false;
            }
            $user->forceFill(['two_factor_last_step' => $step])->save();

            return true;
        }

        $given = self::normalizeRecovery((string) $recoveryCode);
        $codes = $user->two_factor_recovery_codes ?? [];
        foreach ($codes as $index => $stored) {
            if ($given !== '' && hash_equals(self::normalizeRecovery($stored), $given)) {
                unset($codes[$index]);
                $user->forceFill(['two_factor_recovery_codes' => array_values($codes)])->save();

                return true;
            }
        }

        return false;
    }

    /** @return list<string> */
    public static function newRecoveryCodes(): array
    {
        return array_map(fn (): string => Str::lower(Str::random(5).'-'.Str::random(5)), range(1, self::RECOVERY_CODES));
    }

    private static function normalizeRecovery(string $code): string
    {
        return Str::lower(preg_replace('/[^A-Za-z0-9]/', '', $code) ?? '');
    }

    private static function fingerprint(User $user): string
    {
        return hash_hmac('sha256', (string) $user->getAuthPassword(), (string) config('app.key'));
    }
}
