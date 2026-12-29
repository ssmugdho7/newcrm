<?php

namespace App\Support\Browser;

use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Foundation\Http\Middleware\ConvertEmptyStringsToNull;
use Illuminate\Foundation\Http\Middleware\TrimStrings;
use Illuminate\Http\Request;
use Illuminate\Routing\Pipeline;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/** Asks the CRM's own API from inside a request, with the same checks as from outside: permissions, limits, module locks. */
final class InternalApi
{
    /**
     * @param  array<string, mixed>  $input
     * @param  bool  $samePerson  the token is that of the call before: who that is doesn't have to be looked up again
     */
    public static function ask(Request $outer, string $path, array $input = [], ?string $token = null, string $method = 'GET', bool $samePerson = false): Response
    {
        $server = $outer->server->all();
        foreach (['CONTENT_TYPE', 'HTTP_CONTENT_TYPE', 'CONTENT_LENGTH', 'HTTP_CONTENT_LENGTH', 'HTTP_X_HTTP_METHOD_OVERRIDE', 'HTTP_AUTHORIZATION', 'REDIRECT_HTTP_AUTHORIZATION', 'HTTP_COOKIE', 'HTTP_X_CRM_BROWSER', 'HTTP_X_READ_ALONG', 'QUERY_STRING'] as $own) {
            unset($server[$own]);
        }
        $server['HTTP_ACCEPT'] = 'application/json';
        if ($token !== null) {
            $server['HTTP_AUTHORIZATION'] = 'Bearer '.$token;
        }
        // Without a body of its own it would find that of the outer request: what is being saved would filter the lists read with it.
        $inner = Request::create('/api/v1/'.ltrim($path, '/'), $method, $input, [], [], $server, '');

        // Another person may have asked a moment ago.
        if (! $samePerson) {
            Auth::forgetGuards();
        }
        $guard = Auth::getDefaultDriver();
        app()->instance('request', $inner);
        try {
            // Every request from outside goes through these two before it finds its route.
            return (new Pipeline(app()))->send($inner)->through([TrimStrings::class, ConvertEmptyStringsToNull::class])->then(fn (Request $request) => Route::dispatch($request));
        } catch (Throwable $problem) {
            $handler = app(ExceptionHandler::class);
            $handler->report($problem);

            return $handler->render($inner, $problem);
        } finally {
            app()->instance('request', $outer);
            // Routes for signed-in people choose their own way to look for them. The next one may be for everybody.
            Auth::shouldUse($guard);
        }
    }
}
