<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Rejects tokens of deactivated staff and of contacts whose portal access was turned off. */
class EnsureAccountActive
{
    public function handle(Request $request, Closure $next): Response
    {
        abort_if($request->user()?->isDisabled(), 401);

        return $next($request);
    }
}
