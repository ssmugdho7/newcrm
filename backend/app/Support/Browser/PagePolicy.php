<?php

namespace App\Support\Browser;

/**
 * What browsers may do on the CRM's pages. Everything is limited to this site, with a few exceptions by address. A page is
 * opened anew when it has other rules than the one before (frontend/src/platform/entry.browser.tsx): they only count from
 * the first moment.
 */
final class PagePolicy
{
    /** The start of an address and its rules. The first match counts; every other page has the "plain" ones. */
    public const RULES = [
        '/admin' => 'staff',
        '/invoice/' => 'payment',
        '/portal/documents' => 'payment',
        '/portal/agreements' => 'article',
        '/portal/help' => 'article',
        '/knowledge-base' => 'article',
        '/contract/' => 'article',
        '/proposal/' => 'article',
        '/forms/' => 'embedded',
    ];

    /** Square's card form: its script, its frame and the calls it makes (its test site and the real one). */
    private const SQUARE = 'https://sandbox.web.squarecdn.com https://web.squarecdn.com';

    /** The players the API allows in articles, contracts and proposals. */
    private const VIDEOS = 'https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://player.vimeo.com';

    public static function rulesOf(string $path): string
    {
        foreach (self::RULES as $start => $rules) {
            if (str_starts_with($path, $start)) {
                return $rules;
            }
        }

        return 'plain';
    }

    /** @return array<string, string> */
    public static function headers(string $path, bool $secure): array
    {
        $rules = self::rulesOf($path);
        $content = [
            'default-src' => "'self'",
            'script-src' => "'self'",
            'style-src' => "'self' 'unsafe-inline'",
            'img-src' => "'self' data: blob:",
            'font-src' => "'self' data:",
            'connect-src' => "'self'",
            'object-src' => "'none'",
            'base-uri' => "'self'",
            'form-action' => "'self'",
            'frame-ancestors' => "'none'",
        ];
        // Formatted texts may show pictures from other https sites, like the logo in a pasted contract.
        if (in_array($rules, ['article', 'staff'], true)) {
            $content['img-src'] .= ' https:';
            $content['frame-src'] = self::VIDEOS;
        }
        // The browser phone: the microphone, and Twilio's signaling and sound.
        if ($rules === 'staff') {
            $content['connect-src'] .= ' https://*.twilio.com wss://*.twilio.com';
            $content['media-src'] = "'self' blob: https://sdk.twilio.com";
            $content['worker-src'] = "'self' blob:";
        }
        if ($rules === 'payment') {
            $content['script-src'] .= ' '.self::SQUARE;
            $content['style-src'] .= ' '.self::SQUARE;
            $content['font-src'] .= ' https://square-fonts-production-f.squarecdn.com https://d1g145x70srn7h.cloudfront.net';
            $content['connect-src'] .= ' '.self::SQUARE.' https://pci-connect.squareupsandbox.com https://pci-connect.squareup.com';
            $content['frame-src'] = self::SQUARE;
        }
        // Lead forms may be shown inside the company's other websites.
        if ($rules === 'embedded') {
            $content['frame-ancestors'] = '*';
        }

        return array_filter([
            'Content-Security-Policy' => implode('; ', array_map(fn (string $name, string $value): string => "{$name} {$value}", array_keys($content), $content)),
            'X-Content-Type-Options' => 'nosniff',
            'X-Frame-Options' => $rules === 'embedded' ? null : 'DENY',
            'Referrer-Policy' => 'strict-origin-when-cross-origin',
            'Permissions-Policy' => 'camera=(), microphone=('.($rules === 'staff' ? 'self' : '').'), geolocation=(), payment=()',
            'Strict-Transport-Security' => $secure ? 'max-age=31536000; includeSubDomains' : null,
            'X-Robots-Tag' => 'noindex, nofollow',
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
