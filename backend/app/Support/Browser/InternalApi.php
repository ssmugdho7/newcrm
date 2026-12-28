<?php

namespace App\Support\Browser;

use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/** Asks the CRM's own API from inside a request, with the same checks as from outside: permissions, limits, module locks. */
final class InternalApi
{
    /** @param  array<string, mixed>  $input */
    public static function ask(Request $outer, string $path, array $input = [], ?string $token = null, string $method = 'GET'): Response
    {
        $server = $outer->server->all();
        foreach (['CONTENT_TYPE', 'CONTENT_LENGTH', 'HTTP_CONTENT_LENGTH', 'HTTP_AUTHORIZATION', 'REDIRECT_HTTP_AUTHORIZATION', 'HTTP_COOKIE', 'HTTP_X_CRM_BROWSER', 'QUERY_STRING'] as $own) {
            unset($server[$own]);
        }
        $server['HTTP_ACCEPT'] = 'application/json';
        if ($token !== null) {
            $server['HTTP_AUTHORIZATION'] = 'Bearer '.$token;
        }
        $inner = Request::create('/api/v1/'.ltrim($path, '/'), $method, $input, [], [], $server);

        // Another person may have asked a moment ago.
        Auth::forgetGuards();
        app()->instance('request', $inner);
        try {
            return Route::dispatch($inner);
        } catch (Throwable $problem) {
            $handler = app(ExceptionHandler::class);
            $handler->report($problem);

            return $handler->render($inner, $problem);
        } finally {
            app()->instance('request', $outer);
        }
    }
}
