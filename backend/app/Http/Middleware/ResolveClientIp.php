<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Visitors reach this application directly. When another server passes their requests on, all of them
 * come from its address and the sign-in rate limits would treat all visitors as one.
 *
 * When that server proves who it is (a shared secret in X-CRM-Proxy-Secret), the visitor address it forwards in X-CRM-Client-IP becomes the request IP. Anyone else's copy of
 * these headers is ignored, so a direct caller cannot pick a fresh rate-limit bucket per request.
 */
class ResolveClientIp
{
    public const SECRET_HEADER = 'X-CRM-Proxy-Secret';

    public const CLIENT_IP_HEADER = 'X-CRM-Client-IP';

    public function handle(Request $request, Closure $next): Response
    {
        $secret = (string) config('crm.proxy_secret');
        $offered = $request->headers->get(self::SECRET_HEADER);
        $clientIp = trim((string) $request->headers->get(self::CLIENT_IP_HEADER));

        if ($secret !== '' && is_string($offered) && hash_equals($secret, $offered)
            && filter_var($clientIp, FILTER_VALIDATE_IP) !== false) {
            $request->server->set('REMOTE_ADDR', $clientIp);
        }

        $request->headers->remove(self::SECRET_HEADER);
        $request->headers->remove(self::CLIENT_IP_HEADER);

        return $next($request);
    }
}
