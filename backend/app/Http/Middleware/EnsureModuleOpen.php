<?php

namespace App\Http\Middleware;

use App\Support\ModuleLock;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Refuses the routes of a module that is still behind its code. */
class EnsureModuleOpen
{
    public function handle(Request $request, Closure $next, string $module): Response
    {
        abort_unless(ModuleLock::isOpen($module), 423, 'This module is locked.');

        return $next($request);
    }
}
