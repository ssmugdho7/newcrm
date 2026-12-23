<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Rejects tokens of deactivated staff and of contacts whose portal access was turned off. An administrator who
 * opened the portal as a contact can look around, but nothing they press counts as the customer's own.
 */
class EnsureAccountActive
{
    /** The name of the token an administrator gets for looking at the portal as one of the contacts. */
    public const PORTAL_VISIT = 'crm-portal-visit';

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        abort_if($user?->isDisabled(), 401);
        abort_if(self::isVisit($request) && ! $request->isMethodSafe() && ! $request->is('api/v1/auth/logout'), 403, 'You are only looking at the portal. Go back to the CRM to make changes.');

        return $next($request);
    }

    public static function isVisit(Request $request): bool
    {
        $token = $request->user()?->currentAccessToken();

        return $token instanceof PersonalAccessToken && $token->name === self::PORTAL_VISIT;
    }
}
