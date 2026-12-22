<?php

namespace App\Http\Middleware;

use App\Support\Phrases;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Answers a signed-in person in the language of their screens: validation messages come from
 * lang/es/validation.php, and the messages written in the code from lang/es/phrases.php.
 *
 * Emails are not affected: each one is written in its reader's language (see App\Notifications).
 */
class SpeakTheReadersLanguage
{
    public function handle(Request $request, Closure $next): Response
    {
        $locale = $request->user()?->preferredLocale() ?? 'en';
        $before = app()->getLocale();
        app()->setLocale($locale);
        try {
            $response = $next($request);
            if ($locale === 'es' && $response instanceof JsonResponse && $response->getStatusCode() >= 400) {
                $this->translate($response);
            }

            return $response;
        } finally {
            app()->setLocale($before);
        }
    }

    private function translate(JsonResponse $response): void
    {
        $data = $response->getData(true);
        if (! is_array($data)) {
            return;
        }
        if (is_string($data['message'] ?? null)) {
            $data['message'] = Phrases::error($data['message']);
        }
        if (is_array($data['errors'] ?? null)) {
            array_walk_recursive($data['errors'], function (mixed &$message): void {
                $message = is_string($message) ? Phrases::error($message) : $message;
            });
        }
        $response->setData($data);
    }
}
