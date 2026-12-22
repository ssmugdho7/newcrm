<?php

namespace App\Support\Bank;

use App\Support\Integrations\Integrations;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Plaid's API, for reading bank transactions only. People sign in to their bank on Plaid's own page
 * (Hosted Link), so bank passwords never pass through the CRM and the CRM can't move money.
 */
final class Plaid
{
    /** How far back a new connection asks for, in days. Plaid allows up to 730. */
    public const HISTORY_DAYS = 365;

    public static function enabled(): bool
    {
        return filled(Integrations::value('services.plaid.client_id')) && filled(Integrations::value('services.plaid.secret'));
    }

    public static function sandbox(): bool
    {
        return Integrations::value('services.plaid.environment') === 'sandbox';
    }

    public static function base(): string
    {
        return rtrim((string) config(self::sandbox() ? 'services.plaid.sandbox_base' : 'services.plaid.production_base'), '/');
    }

    /** @return array<string, string> */
    public static function headers(): array
    {
        return [
            'PLAID-CLIENT-ID' => (string) Integrations::value('services.plaid.client_id'),
            'PLAID-SECRET' => (string) Integrations::value('services.plaid.secret'),
            'Plaid-Version' => '2020-09-14',
        ];
    }

    /**
     * @param  array<string, mixed>  $body
     * @return array<string, mixed>
     */
    public static function call(string $path, array $body, int $timeout = 6): array
    {
        try {
            $response = Http::withHeaders(self::headers())->acceptJson()->timeout($timeout)->post(self::base().$path, $body);
        } catch (ConnectionException) {
            throw new PlaidError(PlaidError::UNREACHABLE);
        }
        if ($response->failed()) {
            $code = (string) ($response->json('error_code') ?: 'HTTP_'.$response->status());
            // Codes and Plaid's request id only: request bodies hold tokens.
            Log::warning('Plaid request refused', ['path' => $path, 'code' => $code, 'request' => $response->json('request_id')]);
            throw new PlaidError($code);
        }

        return (array) $response->json();
    }

    /**
     * Starts a sign-in on Plaid's page. With an access token, signs in again to that connection.
     *
     * @return array{link_token: string, url: string, expires_at: ?string}
     */
    public static function startLink(int $userId, ?string $accessToken): array
    {
        $body = [
            'client_name' => 'Smart Choice CRM',
            'language' => 'en',
            'country_codes' => ['US'],
            // An opaque id: no names or emails are sent.
            'user' => ['client_user_id' => 'staff-'.$userId],
            'hosted_link' => ['completion_redirect_uri' => rtrim((string) config('crm.frontend_url'), '/').'/admin/accounting/bank?linked=1'],
        ];
        $body += $accessToken !== null ? ['access_token' => $accessToken] : ['products' => ['transactions'], 'transactions' => ['days_requested' => self::HISTORY_DAYS]];
        $answer = self::call('/link/token/create', $body);
        $url = (string) ($answer['hosted_link_url'] ?? '');
        // Staff are sent to this address, so it has to be Plaid's.
        if (! preg_match('#\Ahttps://([a-z0-9-]+\.)*plaid\.com/#i', $url)) {
            throw new PlaidError('NO_HOSTED_LINK');
        }

        return ['link_token' => (string) $answer['link_token'], 'url' => $url, 'expires_at' => $answer['expiration'] ?? null];
    }
}
