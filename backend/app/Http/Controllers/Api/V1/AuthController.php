<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Notifications\AccountPasswordLink;
use App\Support\Legacy\LegacyPassword;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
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

        $minutes = ($input['remember'] ?? false) ? config('crm.remember_minutes') : config('crm.session_minutes');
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
        ]);
        $request->user()->forceFill(['name' => trim($input['name'])]
            + (isset($input['email_notifications']) ? ['email_notifications' => (bool) $input['email_notifications']] : []))->save();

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
