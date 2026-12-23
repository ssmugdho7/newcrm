<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Notifications\AccountPasswordLink;
use App\Support\Auth\TwoFactorChallenge;
use App\Support\Legacy\LegacyPassword;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password as PasswordRule;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $input = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:255'],
            'area' => ['required', Rule::in(['staff', 'customer'])],
            'remember' => ['sometimes', 'boolean'],
        ]);

        $guard = Auth::guard('web');
        $authenticated = $guard->once([
            'email' => Str::lower($input['email']),
            'password' => $input['password'],
        ]);

        if (! $authenticated) {
            $authenticated = $this->signInWithLegacyPassword(Str::lower($input['email']), $input['password']);
            if ($authenticated) {
                $guard->setUser($authenticated);
            }
        }

        $user = $guard->user();

        if (! $authenticated
            || $user->isStaff() !== ($input['area'] === 'staff')
            || $user->isDisabled()
        ) {
            return response()->json(['message' => 'These sign-in details are incorrect.'], 401);
        }

        return self::finishSignIn($user, (bool) ($input['remember'] ?? false));
    }

    /** The first factor is proven. Staff with two-step sign-in still owe a code; everyone else gets a session. */
    public static function finishSignIn(User $user, bool $remember): JsonResponse
    {
        if ($user->hasTwoFactor()) {
            return response()->json([
                'two_factor' => true,
                'challenge' => TwoFactorChallenge::issue($user, $remember),
                'expires_in' => TwoFactorChallenge::TTL_SECONDS,
            ])->header('Cache-Control', 'no-store');
        }

        return self::issueSession($user, $remember);
    }

    /** Second sign-in step: a code from the authenticator app, or a one-time recovery code. */
    public function twoFactorChallenge(Request $request): JsonResponse
    {
        $input = $request->validate([
            'challenge' => ['required', 'string', 'max:4000'],
            'code' => ['nullable', 'required_without:recovery_code', 'string', 'max:20'],
            'recovery_code' => ['nullable', 'string', 'max:40'],
        ]);

        $pending = TwoFactorChallenge::resolve($input['challenge']);
        if ($pending === null) {
            return response()->json(['message' => 'This sign-in expired. Enter your email and password again.', 'expired' => true], 401);
        }
        [$user, $remember] = $pending;

        $key = 'two-factor:'.$user->id;
        if (RateLimiter::tooManyAttempts($key, 5)) {
            return response()->json(['message' => 'Too many codes tried. Wait a few minutes and sign in again.'], 429);
        }

        if (! TwoFactorChallenge::accept($user, $input['code'] ?? null, $input['recovery_code'] ?? null)) {
            RateLimiter::hit($key, 300);

            return response()->json(['message' => 'That code didn\'t work.', 'errors' => ['code' => ['That code didn\'t work. Check the time on your phone, or use a recovery code.']]], 422);
        }
        RateLimiter::clear($key);

        return self::issueSession($user, $remember);
    }

    private static function issueSession(User $user, bool $remember): JsonResponse
    {
        $minutes = $remember ? config('crm.remember_minutes') : config('crm.session_minutes');
        $user->forceFill(['last_login_at' => now()])->saveQuietly();
        $token = $user->createToken('crm-web', ['*'], now()->addMinutes($minutes));

        return response()->json([
            'token' => $token->plainTextToken,
            'expires_in' => $minutes * 60,
            'user' => new UserResource($user),
        ])->header('Cache-Control', 'no-store');
    }

    public function me(Request $request): UserResource
    {
        return new UserResource($request->user());
    }

    public function logout(Request $request): Response
    {
        $request->user()->currentAccessToken()->delete();

        return response()->noContent();
    }

    /**
     * Always answers the same way, so the response never reveals whether an account exists.
     * A link is only sent to an active account in the requested workspace.
     */
    public function forgotPassword(Request $request): JsonResponse
    {
        $input = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'area' => ['required', Rule::in(['staff', 'customer'])],
        ]);

        $user = User::where('email', Str::lower($input['email']))->first();

        if ($user !== null && ! $user->isDisabled() && $user->isStaff() === ($input['area'] === 'staff')) {
            Password::broker()->sendResetLink(['email' => $user->email], function (User $user, string $token): void {
                $user->notify(new AccountPasswordLink($token));
            });
        }

        return response()->json(['message' => 'If that account exists, we sent a link to reset the password.'], 202);
    }

    public function resetPassword(Request $request): JsonResponse
    {
        $input = $request->validate([
            'token' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255'],
            'password' => ['required', 'string', 'max:255', 'confirmed', PasswordRule::min(12)->letters()->numbers()],
        ]);

        $status = Password::broker()->reset(
            ['email' => Str::lower($input['email']), 'token' => $input['token'], 'password' => $input['password']],
            function (User $user, string $password): void {
                $user->forceFill(['password' => $password, 'remember_token' => Str::random(60)])->save();
                $user->tokens()->delete();
            },
        );

        if ($status !== Password::PASSWORD_RESET) {
            return response()->json(['message' => 'This reset link is invalid or has expired. Request a new one.'], 422);
        }

        return response()->json(['message' => 'Your password was changed. You can sign in now.']);
    }

    public function updateProfile(Request $request): UserResource
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email_notifications' => ['sometimes', 'boolean'],
            'locale' => ['sometimes', Rule::in(User::LOCALES)],
        ]);
        $request->user()->forceFill(['name' => trim($input['name'])]
            + (isset($input['email_notifications']) ? ['email_notifications' => (bool) $input['email_notifications']] : [])
            + (isset($input['locale']) ? ['locale' => $input['locale']] : []))->save();

        return new UserResource($request->user());
    }

    /** Changing the password signs out every other session of this account. */
    public function updatePassword(Request $request): Response
    {
        $user = $request->user();
        $input = $request->validate([
            'current_password' => ['required', 'string', 'max:255'],
            'password' => ['required', 'string', 'max:255', 'confirmed', 'different:current_password', PasswordRule::min(12)->letters()->numbers()],
        ]);

        if (! Hash::check($input['current_password'], $user->password)) {
            abort(response()->json(['message' => 'The current password is incorrect.', 'errors' => ['current_password' => ['The current password is incorrect.']]], 422));
        }

        $user->forceFill(['password' => $input['password']])->save();
        $user->tokens()->whereKeyNot($user->currentAccessToken()->getKey())->delete();

        return response()->noContent();
    }

    /**
     * Imported accounts keep their legacy CRM password. On the first correct sign-in it becomes a
     * normal Laravel hash and the legacy hash is dropped, so it is checked at most once per user.
     */
    private function signInWithLegacyPassword(string $email, string $password): ?User
    {
        $user = User::query()->where('email', $email)->whereNotNull('legacy_password_hash')->first();
        if (! $user || ! LegacyPassword::verify($password, $user->legacy_password_hash)) {
            return null;
        }

        $user->forceFill(['password' => $password, 'legacy_password_hash' => null])->save();

        return $user;
    }
}
