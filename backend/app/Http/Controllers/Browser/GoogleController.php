<?php

namespace App\Http\Controllers\Browser;

use App\Http\Controllers\Api\V1\GoogleSignInController;
use App\Http\Controllers\Controller;
use App\Http\Middleware\BrowserSession;
use App\Support\Browser\InternalApi;
use App\Support\Integrations\Integrations;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/** The way to Google and back. Checking the code Google gives is GoogleSignInController's work. */
class GoogleController extends Controller
{
    private const COOKIE = 'smart_choice_google';

    private const PATH = '/auth/google';

    /** Sends the browser to Google with a one-time state and a PKCE challenge; both wait in a cookie scripts can't read. */
    public function start(Request $request): RedirectResponse
    {
        $area = $request->query('area') === 'customer' ? 'customer' : 'staff';
        if (! GoogleSignInController::configured()) {
            return redirect(self::signIn($area));
        }
        [$state, $verifier] = [Str::random(32), Str::random(64)];
        $google = 'https://accounts.google.com/o/oauth2/v2/auth?'.http_build_query([
            'client_id' => Integrations::value('services.google.client_id'),
            'redirect_uri' => GoogleSignInController::redirectUri(),
            'response_type' => 'code',
            'scope' => 'openid email profile',
            'state' => $state,
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='),
            'code_challenge_method' => 'S256',
            'prompt' => 'select_account',
        ]);
        $waiting = json_encode(['state' => $state, 'verifier' => $verifier, 'area' => $area, 'remember' => $request->query('remember') === '1']);

        return redirect()->away($google, 307, ['Cache-Control' => 'private, no-store'])
            ->withCookie(Cookie::create(self::COOKIE, $waiting, now()->addMinutes(10), self::PATH, null, $request->isSecure(), true, false, Cookie::SAMESITE_LAX));
    }

    public function callback(Request $request): RedirectResponse
    {
        $waiting = json_decode((string) ($request->cookies->all()[self::COOKIE] ?? ''), true);
        $area = ($waiting['area'] ?? null) === 'customer' ? 'customer' : 'staff';
        $code = $request->query('code');
        $state = $request->query('state');
        if (! is_string($waiting['state'] ?? null) || ! is_string($waiting['verifier'] ?? null) || ! is_string($code) || ! is_string($state) || ! hash_equals($waiting['state'], $state)) {
            return $this->back($request, self::signIn($area).'?google=failed');
        }

        $answer = InternalApi::ask($request, 'auth/google', [
            'code' => $code, 'code_verifier' => $waiting['verifier'], 'redirect_uri' => GoogleSignInController::redirectUri(),
            'area' => $area, 'remember' => ($waiting['remember'] ?? false) === true,
        ], method: 'POST');
        if (! $answer instanceof JsonResponse || ! $answer->isSuccessful()) {
            return $this->back($request, self::signIn($area).($answer->getStatusCode() === 401 ? '?google=no-account' : '?google=failed'));
        }
        $needsCode = isset($answer->getData()->two_factor);

        return $this->back($request, $needsCode ? self::signIn($area).'?two_step=1' : ($area === 'staff' ? '/admin' : '/portal'), $answer);
    }

    private static function signIn(string $area): string
    {
        return $area === 'staff' ? '/admin/sign-in' : '/sign-in';
    }

    private function back(Request $request, string $to, ?Response $session = null): RedirectResponse
    {
        $response = redirect($to, 303, ['Cache-Control' => 'private, no-store']);
        $response->headers->clearCookie(self::COOKIE, self::PATH, null, $request->isSecure(), true, Cookie::SAMESITE_LAX);
        if ($session !== null) {
            BrowserSession::keep($request, $session);
            foreach ($session->headers->getCookies() as $cookie) {
                $response->headers->setCookie($cookie);
            }
        }

        return $response;
    }
}
