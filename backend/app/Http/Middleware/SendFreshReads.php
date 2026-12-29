<?php

namespace App\Http\Middleware;

use App\Support\Browser\ReadTogether;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

/**
 * After something was saved, the page on the screen is read again. It says in X-Read-Along what that will be
 * (["/leads/12","/leads/12/notes"]), and the new answers travel back with the one to the save: one round trip, not two.
 */
class SendFreshReads
{
    public const HEADER = 'X-Read-Along';

    /** Milliseconds. Whatever is not read by then, the page asks for itself. */
    private const PATIENCE = 600;

    public function handle(Request $request, Closure $next): Response
    {
        $wanted = $request->headers->get(self::HEADER);
        $request->headers->remove(self::HEADER);
        $response = $next($request);
        // Signing in and out changes whose answers these would be (BrowserSession).
        if ($wanted === null || $request->isMethodSafe() || ! $response->isSuccessful() || $request->is('api/v1/auth/*', 'api/v1/public/*', 'api/v1/customers/*/contacts/*/visit')) {
            return $response;
        }
        if (! $response instanceof JsonResponse && $response->getStatusCode() !== 204) {
            return $response;
        }
        try {
            return $this->together($request, $response, $wanted);
        } catch (Throwable $problem) {
            // It is saved: whatever happens here, it must not look as if that had failed.
            report($problem);

            return $response;
        }
    }

    private function together(Request $request, Response $response, string $wanted): Response
    {
        $paths = json_decode($wanted, true);
        $paths = array_slice(array_values(array_unique(array_filter(is_array($paths) ? $paths : [], 'is_string'))), 0, ReadTogether::MOST);
        $token = $request->bearerToken();
        $fresh = [];
        foreach ($paths === [] || $token === null ? [] : ReadTogether::answer($request, $paths, $token, self::PATIENCE) as $i => $part) {
            if ($part['status'] === 200) {
                $fresh[] = '['.json_encode($paths[$i], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES).','.$part['json'].']';
            }
        }
        if ($fresh === []) {
            return $response;
        }
        $body = (string) $response->getContent();
        $status = $response->getStatusCode();
        // A 204 can't have a body, so what it said stands inside.
        $answer = JsonResponse::fromJsonString('{"status":'.$status.',"answer":'.($body === '' ? 'null' : $body).',"reads":['.implode(',', $fresh).']}', $status === 204 ? 200 : $status);
        $answer->headers->add($response->headers->allPreserveCaseWithoutCookies());
        foreach ($response->headers->getCookies() as $cookie) {
            $answer->headers->setCookie($cookie);
        }
        $answer->headers->set('Content-Type', 'application/json');
        $answer->headers->set(self::HEADER, (string) count($fresh));

        return $answer;
    }
}
