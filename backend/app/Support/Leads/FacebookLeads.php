<?php

namespace App\Support\Leads;

/** Facebook lead ads settings and webhook checks. Everything stays off until the server .env has the keys. */
final class FacebookLeads
{
    public static function enabled(): bool
    {
        return filled(config('services.facebook_leads.app_secret'))
            && filled(config('services.facebook_leads.verify_token'))
            && filled(config('services.facebook_leads.page_access_token'));
    }

    /** Facebook signs each POST with the app secret: X-Hub-Signature-256: sha256={hex HMAC of the raw body}. */
    public static function validSignature(string $body, ?string $header): bool
    {
        $secret = (string) config('services.facebook_leads.app_secret');
        if ($secret === '' || $header === null || ! str_starts_with($header, 'sha256=')) {
            return false;
        }

        return hash_equals(hash_hmac('sha256', $body, $secret), substr($header, 7));
    }

    public static function validVerifyToken(?string $token): bool
    {
        $expected = (string) config('services.facebook_leads.verify_token');

        return $expected !== '' && $token !== null && hash_equals($expected, $token);
    }

    public static function graphUrl(string $path): string
    {
        return 'https://graph.facebook.com/'.config('services.facebook_leads.graph_version', 'v25.0').'/'.ltrim($path, '/');
    }
}
