<?php

use App\Http\Middleware\BrowserSession;
use App\Http\Middleware\EnsureModuleOpen;
use App\Http\Middleware\ResolveClientIp;
use App\Http\Middleware\SendFreshReads;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        // Without Laravel's "web" group: the pages keep nothing in a server session (App\Support\Browser\SessionCookies).
        then: fn () => Route::group([], __DIR__.'/../routes/pages.php'),
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Runs first so rate limits and logs see the visitor's address, not that of a server in between.
        $middleware->prepend(ResolveClientIp::class);
        $middleware->api(prepend: [BrowserSession::class], append: [SendFreshReads::class]);
        $middleware->alias(['module-open' => EnsureModuleOpen::class]);
        $middleware->trimStrings(except: ['confirmation', 'contact.password']);
        // API only: unauthenticated requests get a JSON 401 instead of a redirect to a login route.
        $middleware->redirectGuestsTo(fn (): ?string => null);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
