<?php

namespace App\Support\Leads;

use App\Support\Integrations\Integrations;

/** Facebook lead ads settings and webhook checks. Everything stays off until the keys are saved on the Add-ons page or in the server .env. */
final class FacebookLeads
{
    public static function enabled(): bool
    {
        return filled(Integrations::value('services.facebook_leads.app_secret'))
            && filled(Integrations::value('services.facebook_leads.verify_token'))
            && filled(Integrations::value('services.facebook_leads.page_access_token'));
    }

    /** Facebook signs each POST with the app secret: X-Hub-Signature-256: sha256={hex HMAC of the raw body}. */
    public static function validSignature(string $body, ?string $header): bool
    {
        $secret = (string) Integrations::value('services.facebook_leads.app_secret');
        if ($secret === '' || $header === null || ! str_starts_with($header, 'sha256=')) {
            return false;
        }

        return hash_equals(hash_hmac('sha256', $body, $secret), substr($header, 7));
    }

    public static function validVerifyToken(?string $token): bool
    {
        $expected = (string) Integrations::value('services.facebook_leads.verify_token');

        return $expected !== '' && $token !== null && hash_equals($expected, $token);
    }

    public static function graphUrl(string $path): string
    {
        return 'https://graph.facebook.com/'.config('services.facebook_leads.graph_version', 'v25.0').'/'.ltrim($path, '/');
    }
}
