<?php

namespace App\Support\Browser;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Answers several reads of the API in one go, each one exactly as if it had been asked for alone: the same address, the same
 * session and the same checks.
 *
 * Bluehost closes a connection after five quiet seconds, and a new one costs half a second for every request a page sends
 * side by side. A page that asks once is there much sooner than one that asks seven times.
 */
final class ReadTogether
{
    public const MOST = 16;

    /**
     * @param  list<string>  $paths  below /api/v1, with what stands behind the question mark: "/customers?page=1"
     * @param  int  $patience  after so many milliseconds the rest is left to be asked for by the page itself
     * @return list<array{status: int, json: string, ms: int}> in the same order; status 0 means "ask for this one alone"
     */
    public static function answer(Request $outer, array $paths, ?string $token, int $patience = 10_000, bool $samePerson = false): array
    {
        $answers = [];
        $begin = hrtime(true);
        foreach (array_slice($paths, 0, self::MOST) as $path) {
            $start = hrtime(true);
            if (($start - $begin) / 1e6 > $patience) {
                break;
            }
            $answers[] = self::read($outer, $path, $token, $samePerson) + ['ms' => (int) round((hrtime(true) - $start) / 1e6)];
            $samePerson = true;
        }

        return $answers;
    }

    /** @return array{status: int, json: string} */
    private static function read(Request $outer, string $path, ?string $token, bool $samePerson): array
    {
        $alone = ['status' => 0, 'json' => 'null'];
        if (preg_match('#^/[a-z0-9]#i', $path) !== 1 || str_starts_with($path, '/together')) {
            return $alone;
        }
        $answer = InternalApi::ask($outer, $path, [], $token, samePerson: $samePerson);
        // Files and anything else that isn't JSON can't travel with the others.
        if (! $answer instanceof JsonResponse && ! str_contains((string) $answer->headers->get('Content-Type'), 'json') && $answer->getStatusCode() !== 204) {
            return $alone;
        }
        $json = (string) $answer->getContent();

        return ['status' => $answer->getStatusCode(), 'json' => $json === '' ? 'null' : $json];
    }
}
