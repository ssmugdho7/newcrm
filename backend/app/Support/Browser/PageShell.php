<?php

namespace App\Support\Browser;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response as Answer;

/**
 * The one HTML page behind every address of the CRM. The screens themselves are built from frontend/ and work out in the
 * browser what they show. To make that quick, this page already names the files its address needs and brings the answers
 * every first screen asks for: who is signed in, the company's look, the menu.
 */
final class PageShell
{
    /** Pages behind a private link show one record. It comes along, and a wrong link is a 404. */
    private const RECORDS = [
        '#\A/(invoice|estimate)/(\d{1,15})/([A-Za-z0-9]{8,64})\z#' => '/public/documents/$1/$2/$3',
        '#\A/(contract|proposal)/(\d{1,15})/([A-Za-z0-9]{8,64})\z#' => '/public/agreements/$1/$2/$3',
        '#\A/subcontract/(\d{1,15})/([A-Za-z0-9]{40})\z#' => '/public/vendor-contracts/$1/$2',
        '#\A/purchase-order/(\d{1,15})/([A-Za-z0-9]{40})\z#' => '/public/purchase-orders/$1/$2',
        '#\A/vendor-portal/(\d{1,15})/([A-Za-z0-9]{40})\z#' => '/public/vendor-portal/$1/$2',
        '#\A/booking/([A-Za-z0-9]{32,64})\z#' => '/public/bookings/$1',
        '#\A/note/([a-f0-9]{48})\z#' => '/public/notes/$1',
        '#\A/forms/wtl/([A-Za-z0-9]{8,64})\z#' => '/public/lead-forms/$1',
        '#\A/knowledge-base/article/([A-Za-z0-9-]{1,191})\z#' => '/public/knowledge-base/articles/$1',
    ];

    /** So many milliseconds the page waits for its own answers. What is missing then, it asks for itself. */
    private const PATIENCE = 250;

    public static function show(Request $request): Answer
    {
        $path = '/'.ltrim($request->path(), '/');
        $shell = @file_get_contents(self::built('index.html'));
        if ($shell === false) {
            return new Response('The CRM is being updated. Try again in a minute.', 503, ['Retry-After' => '60', 'Content-Type' => 'text/plain; charset=utf-8']);
        }
        $files = self::filesOf($path);
        $token = SessionCookies::token($request);
        [$answers, $found, $signedIn, $known] = self::answers($request, $path, $token);

        $look = json_decode($answers['/public/appearance'] ?? '', true)['data'] ?? [];
        $brand = is_string($look['brand_name'] ?? null) ? $look['brand_name'] : 'Smart Choice';
        $site = $brand.' CRM';
        $theme = $request->cookies->all()['crm_theme'] ?? null;
        $icon = is_string($look['favicon_image'] ?? null) ? '/appearance-media/'.$look['favicon_image'] : null;
        $head = '<title>'.e($site).'</title>'
            .'<meta name="description" content="'.e("The {$brand} workspace and customer portal.").'">'
            .($icon ? '<link rel="icon" href="'.e($icon).'"><link rel="apple-touch-icon" href="'.e($icon).'">' : '')
            .implode('', array_map(fn (string $file): string => '<link rel="modulepreload" href="'.e($file).'">', $files ?? []))
            .'<script type="application/json" id="crm-start" data-known="'.e((string) json_encode($known, JSON_UNESCAPED_SLASHES)).'">'.self::json($answers).'</script>';
        $page = '<html lang="en" data-site="'.e($site).'" data-rules="'.e((string) json_encode(PagePolicy::RULES, JSON_UNESCAPED_SLASHES)).'"'
            .(in_array($theme, ['light', 'dark'], true) ? ' data-theme="'.$theme.'"' : '').'>';

        $response = new Response(strtr($shell, ['<html lang="en">' => $page, '<title>CRM</title>' => $head]), $files === null || ! $found ? 404 : 200, PagePolicy::headers($path, $request->isSecure()));
        if ($token !== null && ! $signedIn) {
            // The session ran out. A visit to the portal still knows the way back.
            SessionCookies::expire($request, $response);
        } else {
            SessionCookies::tell($request, $response);
        }

        return $response;
    }

    /**
     * The files of the screen at this address, or null when there is none (pages.json is written by frontend/vite/pages.ts).
     *
     * @return ?list<string>
     */
    private static function filesOf(string $path): ?array
    {
        $built = json_decode((string) @file_get_contents(self::built('pages.json')), true) ?? ['files' => [], 'pages' => []];
        foreach ($built['pages'] as $page) {
            if (preg_match('#'.str_replace('#', '\#', $page['path']).'#D', $path)) {
                return array_map(fn (int $number): string => $built['files'][$number], $page['files']);
            }
        }

        return null;
    }

    /** @return array{array<string, string>, bool, bool, list<string>} the answers by address, whether the record exists, whether somebody is signed in, and what this page is known to read */
    private static function answers(Request $request, string $path, ?string $token): array
    {
        $answers = [];
        $asked = false;
        $ask = function (string $address, ?string $token = null) use ($request, &$answers, &$asked): int {
            $answer = InternalApi::ask($request, $address, [], $token, samePerson: $token !== null && $asked);
            $asked = $token !== null;
            if ($answer->getStatusCode() === 200) {
                $answers[$address] = (string) $answer->getContent();
            }

            return $answer->getStatusCode();
        };
        $ask('/public/appearance');
        $signedIn = $token !== null && $ask('/auth/me', $token) !== 401;
        $found = true;
        $known = [];
        if ($signedIn && str_starts_with($path, '/admin')) {
            foreach (['/addons/navigation', '/timer', '/notifications', '/settings/upload-types'] as $address) {
                $ask($address, $token);
            }
        } elseif ($signedIn && str_starts_with($path, '/portal')) {
            if ($ask('/public/store?summary=1') === 404) {
                // It is closed (frontend/src/lib/store-server.ts).
                $answers['/public/store?summary=1'] = 'null';
            }
            $ask('/settings/upload-types', $token);
        } elseif (in_array($path, ['/sign-in', '/admin/sign-in'], true)) {
            $ask('/public/google-sign-in');
            $ask('/public/customer-signup');
        }
        // With a search or another filter the page reads something else.
        $user = $signedIn && $request->getQueryString() === null ? Auth::guard('sanctum')->user() : null;
        if ($user instanceof User) {
            $known = PageReads::of($user, $path);
            $slow = [];
            foreach (ReadTogether::answer($request, $known, $token, self::PATIENCE, samePerson: true) as $i => $part) {
                if ($part['status'] === 200) {
                    $answers[$known[$i]] = $part['json'];
                }
                if ($part['ms'] > self::PATIENCE) {
                    $slow[] = $i;
                }
            }
            if ($slow !== []) {
                PageReads::leaveOut($user, $path, $slow);
            }
        }
        foreach (self::RECORDS as $pattern => $address) {
            if (preg_match($pattern, $path)) {
                $found = $ask(preg_replace($pattern, $address, $path)) !== 404;
            }
        }

        return [$answers, $found, $signedIn, $known];
    }

    /** @param  array<string, string>  $answers  each one JSON already */
    private static function json(array $answers): string
    {
        $parts = array_map(fn (string $address, string $answer): string => json_encode($address, JSON_UNESCAPED_SLASHES).':'.$answer, array_keys($answers), $answers);

        // "<" only stands inside texts there, and could end the script element.
        return str_replace('<', '\u003c', '{'.implode(',', $parts).'}');
    }

    private static function built(string $file): string
    {
        return config('crm.frontend_build').'/'.$file;
    }
}
