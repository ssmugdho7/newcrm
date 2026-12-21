<?php

namespace App\Support\Phone;

use App\Support\Integrations\Integrations;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * The few Twilio REST calls the CRM makes, and the signature check on Twilio's webhooks.
 * Everything is off until TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM are set.
 */
final class Twilio
{
    public static function enabled(): bool
    {
        return Integrations::value('services.twilio.account_sid') !== '' && Integrations::value('services.twilio.auth_token') !== ''
            && PhoneNumber::normalize((string) Integrations::value('services.twilio.from')) !== null;
    }

    public static function browserEnabled(): bool
    {
        return self::enabled() && config('services.twilio.browser_enabled')
            && filled(config('services.twilio.api_key_sid'))
            && filled(config('services.twilio.api_key_secret'))
            && filled(config('services.twilio.application_sid'));
    }

    public static function identity(int $user): string
    {
        return 'newcrm_staff_'.$user;
    }

    public static function from(): string
    {
        return (string) PhoneNumber::normalize((string) Integrations::value('services.twilio.from'));
    }

    /** The public URL Twilio calls for one of our webhook paths, such as "sms" or "voice/incoming". */
    public static function webhookUrl(string $path, array $query = []): string
    {
        $url = rtrim((string) config('services.twilio.webhook_base'), '/').'/'.ltrim($path, '/');

        return $query === [] ? $url : $url.'?'.http_build_query($query);
    }

    /**
     * Twilio signs each webhook: base64 HMAC-SHA1 of the full URL followed by every POST field
     * (sorted by name, name then value), keyed with the auth token. We rebuild the URL from the
     * configured base, so a proxy in front of the API can't break the check.
     */
    public static function validRequest(Request $request, string $path): bool
    {
        $token = (string) Integrations::value('services.twilio.auth_token');
        $signature = $request->header('X-Twilio-Signature');
        if ($token === '' || ! is_string($signature) || $signature === '') {
            return false;
        }
        $url = self::webhookUrl($path, $request->query());
        $fields = $request->isMethod('post') ? $request->post() : [];
        ksort($fields, SORT_STRING);
        $data = $url;
        foreach ($fields as $name => $value) {
            $data .= $name.(is_array($value) ? implode('', $value) : (string) $value);
        }

        return hash_equals(base64_encode(hash_hmac('sha1', $data, $token, true)), $signature);
    }

    /**
     * @return array{sid: string, status: string}
     *
     * @throws RuntimeException when Twilio refuses or can't be reached
     */
    public static function sendText(string $to, string $body): array
    {
        $data = self::post('Messages.json', [
            'To' => $to,
            'From' => self::from(),
            'Body' => $body,
            'StatusCallback' => self::webhookUrl('sms/status'),
        ]);

        return ['sid' => (string) ($data['sid'] ?? ''), 'status' => (string) ($data['status'] ?? 'queued')];
    }

    /**
     * Rings the staff member's own phone first; when they answer, Twilio fetches the TwiML at
     * $answerUrl, which dials the customer from the business number.
     *
     * @return array{sid: string, status: string}
     */
    public static function startCall(string $staffPhone, string $answerUrl, string $statusUrl): array
    {
        $data = self::post('Calls.json', [
            'To' => $staffPhone,
            'From' => self::from(),
            'Url' => $answerUrl,
            'StatusCallback' => $statusUrl,
            'StatusCallbackEvent' => 'initiated ringing answered completed',
            'Timeout' => 25,
        ]);

        return ['sid' => (string) ($data['sid'] ?? ''), 'status' => (string) ($data['status'] ?? 'queued')];
    }

    /** The audio of a recording, as MP3, for staff to play back through the API. */
    public static function recording(string $recordingSid): string
    {
        abort_unless(preg_match('/\ARE[0-9a-f]{32}\z/', $recordingSid) === 1, 404);
        try {
            $response = self::client()->get(self::accountPath("Recordings/{$recordingSid}.mp3"));
        } catch (ConnectionException) {
            abort(502, 'Twilio could not be reached.');
        }
        abort_unless($response->successful(), $response->status() === 404 ? 404 : 502);

        return $response->body();
    }

    private static function post(string $path, array $fields): array
    {
        try {
            $response = self::client()->asForm()->post(self::accountPath($path), $fields);
        } catch (ConnectionException) {
            throw new RuntimeException('Twilio could not be reached. Try again in a minute.');
        }
        if (! $response->successful()) {
            $message = $response->json('message');
            throw new RuntimeException(is_string($message) && $message !== '' ? 'Twilio refused it: '.$message : 'Twilio refused it.');
        }

        return (array) $response->json();
    }

    private static function client(): PendingRequest
    {
        return Http::baseUrl(rtrim((string) config('services.twilio.api_base'), '/'))
            ->withBasicAuth((string) Integrations::value('services.twilio.account_sid'), (string) Integrations::value('services.twilio.auth_token'))
            ->acceptJson()->timeout(15);
    }

    private static function accountPath(string $path): string
    {
        return '/2010-04-01/Accounts/'.rawurlencode((string) Integrations::value('services.twilio.account_sid')).'/'.$path;
    }
}
