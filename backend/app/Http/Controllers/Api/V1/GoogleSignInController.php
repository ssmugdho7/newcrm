<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Integrations\Integrations;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Sign in with Google for people who already have an account here. The Next.js server runs the
 * browser redirect (with PKCE and a state cookie) and hands the one-time code to this endpoint,
 * which alone holds the client secret. Google accounts never create CRM accounts.
 */
class GoogleSignInController extends Controller
{
    public const TOKEN_URL = 'https://oauth2.googleapis.com/token';

    public const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

    public static function configured(): bool
    {
        return Integrations::value('services.google.client_id') !== '' && Integrations::value('services.google.client_secret') !== ''
            && Integrations::value('services.google.client_id') !== null && Integrations::value('services.google.client_secret') !== null;
    }

    public static function redirectUri(): string
    {
        return rtrim((string) config('crm.frontend_url'), '/').'/auth/google/callback';
    }

    public function __invoke(Request $request): JsonResponse
    {
        abort_unless(self::configured(), 503, 'Google sign-in is not set up.');
        $input = $request->validate([
            'code' => ['required', 'string', 'max:2048'],
            'code_verifier' => ['required', 'string', 'min:43', 'max:128'],
            'redirect_uri' => ['required', 'string', Rule::in([self::redirectUri()])],
            'area' => ['required', Rule::in(['staff', 'customer'])],
            'remember' => ['sometimes', 'boolean'],
        ]);

        $token = Http::asForm()->timeout(10)->post(self::TOKEN_URL, [
            'code' => $input['code'],
            'client_id' => Integrations::value('services.google.client_id'),
            'client_secret' => Integrations::value('services.google.client_secret'),
            'redirect_uri' => $input['redirect_uri'],
            'grant_type' => 'authorization_code',
            'code_verifier' => $input['code_verifier'],
        ]);
        $accessToken = $token->successful() ? $token->json('access_token') : null;
        if (! is_string($accessToken) || $accessToken === '') {
            return $this->refuse('Google did not confirm this sign-in. Try again.');
        }

        $profile = Http::withToken($accessToken)->timeout(10)->get(self::USERINFO_URL);
        $sub = $profile->json('sub');
        $email = $profile->json('email');
        if (! $profile->successful() || ! is_string($sub) || $sub === '' || ! is_string($email) || $profile->json('email_verified') !== true) {
            return $this->refuse('Google did not share a verified email address.');
        }

        $user = User::query()->where('google_sub', $sub)->first()
            ?? User::query()->where('email', Str::lower($email))->whereNull('google_sub')->first();
        if ($user === null || $user->isDisabled() || $user->isStaff() !== ($input['area'] === 'staff')) {
            return $this->refuse('No account in this workspace uses that Google address.', 'no_account');
        }
        if ($user->google_sub === null) {
            $user->forceFill(['google_sub' => $sub])->save();
        }

        return AuthController::finishSignIn($user, (bool) ($input['remember'] ?? false));
    }

    private function refuse(string $message, string $reason = 'failed'): JsonResponse
    {
        return response()->json(['message' => $message, 'reason' => $reason], 401);
    }
}
