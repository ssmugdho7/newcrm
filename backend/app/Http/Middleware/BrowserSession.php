<?php

namespace App\Http\Middleware;

use App\Support\Browser\SessionCookies;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * The CRM's own pages call the API without ever seeing a token: the session is in a cookie only this server reads.
 *
 * The cookie counts only together with the X-CRM-Browser header. Another site can make a browser send the cookie along, but
 * it can't add a header without this server's permission, which config/cors.php gives to nobody. "guest" asks as somebody
 * who is not signed in, whoever is. Callers without the header, like Square or Twilio, are not touched.
 */
class BrowserSession
{
    public const HEADER = 'X-CRM-Browser';

    public function handle(Request $request, Closure $next): Response
    {
        $as = $request->headers->get(self::HEADER);
        if (! in_array($as, ['session', 'guest'], true)) {
            return $next($request);
        }
        $token = $as === 'session' ? SessionCookies::token($request) : null;
        if ($token !== null) {
            $request->headers->set('Authorization', 'Bearer '.$token);
        }
        $codeStep = $request->is('api/v1/auth/two-factor-challenge');
        if ($codeStep && $request->isMethod('POST')) {
            $request->merge(['challenge' => SessionCookies::challenge($request)]);
        }

        $response = $next($request);

        if ($request->is('api/v1/auth/login', 'api/v1/auth/google', 'api/v1/auth/register', 'api/v1/customers/*/contacts/*/visit') || $codeStep) {
            self::keep($request, $response);
        }
        if ($codeStep && ($request->isMethod('DELETE') || $response->getStatusCode() === 401)) {
            SessionCookies::forgetChallenge($request, $response);
        }
        if ($request->is('api/v1/auth/logout')) {
            SessionCookies::end($request, $response);
        }

        return $response;
    }

    /** Puts a session or a waiting sign-in from the answer into its cookie, and takes it out of the answer. */
    public static function keep(Request $request, Response $response): void
    {
        if (! $response instanceof JsonResponse || ! $response->isSuccessful()) {
            return;
        }
        $answer = $response->getData();
        $given = $answer->data ?? $answer;
        if (is_string($given->token ?? null)) {
            if (preg_match('#\Aapi/v1/customers/(\d+)/contacts/\d+/visit\z#', $request->path(), $match)) {
                SessionCookies::visitPortal($request, $response, $given->token, (int) $given->expires_in, "/admin/customers/{$match[1]}");
            } else {
                SessionCookies::start($request, $response, $given->token, (int) $given->expires_in);
            }
            unset($given->token);
            $response->setData($answer);
        } elseif (is_string($given->challenge ?? null)) {
            SessionCookies::askForCode($request, $response, $given->challenge, (int) $given->expires_in);
            unset($given->challenge);
            $response->setData($answer);
        }
    }
}
