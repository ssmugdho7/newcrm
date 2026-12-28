<?php

namespace App\Http\Controllers\Browser;

use App\Http\Controllers\Controller;
use App\Support\Browser\InternalApi;
use App\Support\Browser\SessionCookies;
use Illuminate\Http\Request;
use Illuminate\Http\Response as Text;
use Symfony\Component\HttpFoundation\Response;

/**
 * Files people open or save, by the addresses in routes/pages.php. The API decides who may have them. Here it is only made
 * sure that a browser never runs one: pictures and PDFs may show in the page, anything else is saved.
 */
class FileController extends Controller
{
    private const PICTURES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

    private const KEPT = [
        'nobody' => 'private, no-store', 'minutes' => 'private, max-age=300', 'everybody' => 'public, max-age=300',
        'day' => 'public, max-age=86400, immutable', 'always' => 'public, max-age=31536000, immutable',
    ];

    /**
     * The route says: "from", its address in the API; "kind", one of pdf, list, file, media, picture and sound; "keep", who may
     * keep a copy and how long (KEPT); "orElse", another address for signed-in people when the first has none.
     */
    public function __invoke(Request $request): Response
    {
        [$from, $kind, $keep, $orElse] = [$request->route('from'), $request->route('kind'), $request->route('keep', 'nobody'), $request->route('orElse')];
        $place = fn (string $path): string => preg_replace_callback('/\{(\w+)\}/', fn (array $match): string => (string) $request->route($match[1]), $path);
        $token = SessionCookies::token($request);
        $query = $request->query();
        $view = $kind === 'pdf' && ($query['view'] ?? null) === '1' && ! str_starts_with($from, 'public/');
        unset($query['view']);
        // Chosen rows come as "4,8,15", which keeps the address short.
        if (is_string($query['ids'] ?? null)) {
            $query['ids'] = array_slice(array_filter(explode(',', $query['ids']), 'ctype_digit'), 0, 500);
        }

        $file = InternalApi::ask($request, $place($from), $query, $token);
        if ($orElse !== null && $token !== null && ! $file->isSuccessful()) {
            $file = InternalApi::ask($request, $place($orElse), $query, $token);
            $keep = 'nobody';
        }

        return $file->isSuccessful() ? $this->safely($file, $kind, $keep, $view) : $this->refused($file, $token !== null);
    }

    private function safely(Response $file, string $kind, string $keep, bool $view): Response
    {
        $type = strtolower(trim(explode(';', (string) $file->headers->get('Content-Type'))[0]));
        $given = (string) $file->headers->get('Content-Disposition');
        $picture = in_array($type, self::PICTURES, true);
        $shown = match ($kind) {
            'picture' => $picture,
            'media' => ($picture || $type === 'application/pdf') && str_starts_with($given, 'inline'),
            'sound' => str_starts_with($type, 'audio/'),
            'pdf' => $view,
            default => false,
        };
        // Lists stay readable as what they are; browsers save them because of the line below.
        $plain = $kind === 'list' && in_array($type, ['text/csv', 'text/plain'], true);
        $name = preg_match('/\A(?:inline|attachment)\s*(;.+)\z/i', $given, $match) ? $match[1] : '';

        $file->headers->set('Content-Type', match (true) {
            $kind === 'pdf' => 'application/pdf',
            $plain => $type.'; charset=utf-8',
            $shown => $type,
            default => 'application/octet-stream',
        });
        $file->headers->set('Content-Disposition', ($shown ? 'inline' : 'attachment').$name);
        $file->headers->set('Cache-Control', self::KEPT[$keep]);
        $file->headers->set('X-Content-Type-Options', 'nosniff');
        if ($shown && $picture) {
            $file->headers->set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
        }

        return $file;
    }

    private function refused(Response $answer, bool $signedIn): Response
    {
        $status = $answer->getStatusCode();
        $said = $status === 422 ? json_decode((string) $answer->getContent(), true)['message'] ?? null : null;
        $text = $said ?? ($status === 401 && ! $signedIn ? 'Sign in to open this file.' : 'This file is unavailable.');

        return new Text($text, $status, ['Content-Type' => 'text/plain; charset=utf-8', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }
}
