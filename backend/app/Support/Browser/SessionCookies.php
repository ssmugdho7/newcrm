<?php

namespace App\Support\Browser;

use App\Http\Middleware\EnsureAccountActive;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Cookie;
use Symfony\Component\HttpFoundation\Response;

/**
 * Who is signed in, for people who use the CRM in a browser. The session itself is in cookies that scripts can't read, so
 * nothing on a page can take it along. Two more cookies only say that there is one.
 */
final class SessionCookies
{
    /** The session (a Sanctum token). */
    private const SESSION = 'smart_choice_session';

    /** Between the password (or Google) and the code from the authenticator app. */
    private const CHALLENGE = 'smart_choice_2fa';

    /** An administrator looks at the portal as a contact: their own session waits here, with the page they came from. */
    private const VISIT = 'smart_choice_visit';

    /** For the pages: whether asking who is signed in makes sense (frontend/src/lib/api.ts). */
    private const SIGNED_IN = 'smart_choice_signed_in';

    private const VISITING = 'smart_choice_visiting';

    private const REMEMBERED = 30 * 24 * 60 * 60;

    public static function token(Request $request): ?string
    {
        return self::read($request, self::SESSION);
    }

    public static function challenge(Request $request): ?string
    {
        return self::read($request, self::CHALLENGE);
    }

    /** Somebody signed in. Whoever was signed in here before is signed out. */
    public static function start(Request $request, Response $response, string $token, int $seconds): void
    {
        $before = self::token($request);
        if ($before !== null && $before !== $token) {
            PersonalAccessToken::findToken($before)?->delete();
        }
        self::forget($request, $response, self::CHALLENGE, self::VISIT, self::VISITING);
        self::keep($request, $response, $token, $seconds);
    }

    public static function askForCode(Request $request, Response $response, string $challenge, int $seconds): void
    {
        self::write($request, $response, self::CHALLENGE, $challenge, $seconds);
    }

    public static function forgetChallenge(Request $request, Response $response): void
    {
        self::forget($request, $response, self::CHALLENGE);
    }

    public static function visitPortal(Request $request, Response $response, string $token, int $seconds, string $back): void
    {
        self::write($request, $response, self::VISIT, (string) json_encode(['token' => self::token($request), 'back' => $back]), self::REMEMBERED);
        self::write($request, $response, self::VISITING, '1', self::REMEMBERED, readable: true);
        self::keep($request, $response, $token, $seconds);
    }

    /** Gives the administrator their own session back and says which page they came from. The API ends that session at its usual time. */
    public static function endVisit(Request $request, Response $response): string
    {
        $kept = json_decode(self::read($request, self::VISIT) ?? '', true);
        self::forget($request, $response, self::VISIT, self::VISITING);
        if (! is_array($kept) || ! is_string($kept['token'] ?? null)) {
            self::forget($request, $response, self::SESSION, self::SIGNED_IN);

            return '/admin/sign-in';
        }
        $visit = PersonalAccessToken::findToken((string) self::token($request));
        if ($visit?->name === EnsureAccountActive::PORTAL_VISIT) {
            $visit->delete();
        }
        self::keep($request, $response, $kept['token'], self::REMEMBERED);

        return is_string($kept['back'] ?? null) && preg_match('#\A/admin/customers/\d{1,15}\z#', $kept['back']) ? $kept['back'] : '/admin';
    }

    public static function end(Request $request, Response $response): void
    {
        self::forget($request, $response, self::SESSION, self::SIGNED_IN, self::CHALLENGE, self::VISIT, self::VISITING);
    }

    /** The session is over by time. An administrator's own one, if it waits, stays. */
    public static function expire(Request $request, Response $response): void
    {
        self::forget($request, $response, self::SESSION, self::SIGNED_IN);
    }

    /** The two cookies the pages may read say the same as the ones they may not. */
    public static function tell(Request $request, Response $response): void
    {
        foreach ([[self::SESSION, self::SIGNED_IN], [self::VISIT, self::VISITING]] as [$real, $told]) {
            $there = self::read($request, $real) !== null;
            if ($there && self::read($request, $told) === null) {
                self::write($request, $response, $told, '1', self::REMEMBERED, readable: true);
            }
            if (! $there) {
                self::forget($request, $response, $told);
            }
        }
    }

    private static function keep(Request $request, Response $response, string $token, int $seconds): void
    {
        self::write($request, $response, self::SESSION, $token, $seconds);
        self::write($request, $response, self::SIGNED_IN, '1', $seconds, readable: true);
    }

    private static function read(Request $request, string $name): ?string
    {
        $value = $request->cookies->all()[$name] ?? null;

        return is_string($value) && $value !== '' ? $value : null;
    }

    /** Lax, not strict: people come from links in emails, and back from Google. */
    private static function write(Request $request, Response $response, string $name, string $value, int $seconds, bool $readable = false): void
    {
        $response->headers->setCookie(Cookie::create($name, $value, now()->addSeconds($seconds), '/', null, $request->isSecure(), ! $readable, false, Cookie::SAMESITE_LAX));
    }

    private static function forget(Request $request, Response $response, string ...$names): void
    {
        foreach ($names as $name) {
            if ($request->cookies->has($name)) {
                $response->headers->clearCookie($name, '/', null, $request->isSecure(), ! in_array($name, [self::SIGNED_IN, self::VISITING], true), Cookie::SAMESITE_LAX);
            }
        }
    }
}
