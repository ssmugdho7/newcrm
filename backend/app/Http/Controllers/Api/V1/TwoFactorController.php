<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Auth\Totp;
use App\Support\Auth\TwoFactorChallenge;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Hash;

/** Staff turn on two-step sign-in with an authenticator app. */
class TwoFactorController extends Controller
{
    /** Starts setup: a new secret that is not used for sign-in until a code confirms it. */
    public function store(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $this->checkPassword($request, $user);
        abort_if($user->hasTwoFactor(), 409, 'Two-step sign-in is already on.');

        $secret = Totp::generateSecret();
        $user->forceFill(['two_factor_secret' => $secret, 'two_factor_confirmed_at' => null, 'two_factor_recovery_codes' => null, 'two_factor_last_step' => null])->save();

        return response()->json(['data' => [
            'secret' => $secret,
            'otpauth_uri' => Totp::uri($secret, $user->email ?? $user->name, (string) config('crm.two_factor_issuer')),
        ]])->header('Cache-Control', 'no-store');
    }

    public function confirm(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate(['code' => ['required', 'string', 'max:20']]);
        abort_if($user->hasTwoFactor(), 409, 'Two-step sign-in is already on.');
        abort_if($user->two_factor_secret === null, 409, 'Start setup again.');

        $step = Totp::verify((string) $user->two_factor_secret, $input['code']);
        if ($step === null) {
            return response()->json(['message' => 'That code didn\'t work.', 'errors' => ['code' => ['That code didn\'t work. Enter the current 6-digit code from the app.']]], 422);
        }
        $codes = TwoFactorChallenge::newRecoveryCodes();
        $user->forceFill(['two_factor_confirmed_at' => now(), 'two_factor_last_step' => $step, 'two_factor_recovery_codes' => $codes])->save();
        // Other sessions were opened with the password alone.
        $user->tokens()->whereKeyNot($user->currentAccessToken()->getKey())->delete();

        return response()->json(['data' => ['recovery_codes' => $codes]])->header('Cache-Control', 'no-store');
    }

    public function recoveryCodes(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $this->checkPassword($request, $user);
        abort_unless($user->hasTwoFactor(), 409, 'Turn on two-step sign-in first.');
        $codes = TwoFactorChallenge::newRecoveryCodes();
        $user->forceFill(['two_factor_recovery_codes' => $codes])->save();

        return response()->json(['data' => ['recovery_codes' => $codes]])->header('Cache-Control', 'no-store');
    }

    public function destroy(Request $request): Response
    {
        $user = $this->staff($request);
        $this->checkPassword($request, $user);
        self::clear($user);

        return response()->noContent();
    }

    /** An administrator turns it off for a staff member who lost their phone and recovery codes. */
    public function reset(Request $request, int $member): Response
    {
        Gate::authorize('manage-crm');
        $target = User::query()->whereIn('role', ['admin', 'staff'])->findOrFail($member);
        abort_if($target->is($request->user()), 409, 'Turn off your own two-step sign-in from your profile.');
        self::clear($target);
        $target->tokens()->delete();

        return response()->noContent();
    }

    public static function clear(User $user): void
    {
        $user->forceFill(['two_factor_secret' => null, 'two_factor_confirmed_at' => null, 'two_factor_recovery_codes' => null, 'two_factor_last_step' => null])->save();
    }

    private function staff(Request $request): User
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);

        return $user;
    }

    private function checkPassword(Request $request, User $user): void
    {
        $input = $request->validate(['current_password' => ['required', 'string', 'max:255']]);
        if (! Hash::check($input['current_password'], $user->password)) {
            abort(response()->json(['message' => 'The current password is incorrect.', 'errors' => ['current_password' => ['The current password is incorrect.']]], 422));
        }
    }
}
