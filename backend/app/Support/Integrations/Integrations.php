<?php

namespace App\Support\Integrations;

use App\Http\Controllers\Api\V1\GoogleSignInController;
use App\Models\IntegrationCredential;
use App\Support\Phone\PhoneNumber;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * The outside services the CRM can use, and their keys. A key typed in on the Add-ons page is saved encrypted
 * and takes the place of the same key in the server .env; anything not saved here still comes from the .env.
 * Secret values are write-only: the API only says whether one is saved.
 */
class Integrations
{
    /** @var array<string, mixed> the .env values, kept so removing a saved key falls back to them */
    private static array $fromServer = [];

    /**
     * @return array<string, array{name: string, summary: string, benefits: list<string>, off: string, console: array{label: string, url: string}, page: ?array{label: string, href: string}, fields: list<array{key: string, label: string, help: string, secret: bool, required: bool, config: string, type?: string, options?: array<string, string>, rule?: string, message?: string}>}>
     */
    public static function catalog(): array
    {
        return [
            'twilio' => [
                'name' => 'Phone calls and texts (Twilio)',
                'summary' => 'Call and text customers from the CRM using your business number.',
                'benefits' => [
                    'Two-way texting with leads and customers, with STOP handled for you',
                    'Calls placed from the CRM ring your phone first, then the customer',
                    'Incoming calls, voicemail and recordings saved on the right record',
                    'Automatic appointment and payment texts (each one off until you turn it on)',
                ],
                'off' => 'No texts or calls go out or come in through the CRM. Past calls and texts stay.',
                'console' => ['label' => 'Open the Twilio console', 'url' => 'https://console.twilio.com/'],
                'page' => ['label' => 'Phone settings', 'href' => '/admin/phone/settings'],
                'fields' => [
                    ['key' => 'account_sid', 'label' => 'Account SID', 'help' => 'On the Twilio console home page, under Account Info. It starts with AC.', 'secret' => false, 'required' => true,
                        'config' => 'services.twilio.account_sid', 'rule' => '/\AAC[0-9a-f]{32}\z/', 'message' => 'An Account SID is AC followed by 32 letters and numbers.'],
                    ['key' => 'auth_token', 'label' => 'Auth token', 'help' => 'Under Account Info too: press Show, then copy it.', 'secret' => true, 'required' => true,
                        'config' => 'services.twilio.auth_token', 'rule' => '/\A[0-9a-f]{32}\z/', 'message' => 'An auth token is 32 letters and numbers.'],
                    ['key' => 'from', 'label' => 'Business phone number', 'help' => 'Your Twilio number, under Phone Numbers > Active numbers. For example +1 813 555 0100.', 'secret' => false, 'required' => true,
                        'config' => 'services.twilio.from', 'type' => 'tel'],
                ],
            ],
            'telegram' => [
                'name' => 'Telegram alerts',
                'summary' => 'Short messages in Telegram when something happens in the CRM.',
                'benefits' => [
                    'A message as soon as a lead comes in, an invoice goes out or a payment arrives',
                    'New support tickets and booking requests too, if you want them',
                    'Up to 5 chats, such as the office group',
                ],
                'off' => 'No alerts are sent. The chats and events you chose are kept.',
                'console' => ['label' => 'Open @BotFather in Telegram', 'url' => 'https://t.me/BotFather'],
                'page' => ['label' => 'Choose chats and events', 'href' => '/admin/telegram'],
                'fields' => [
                    ['key' => 'bot_token', 'label' => 'Bot token', 'help' => 'In Telegram, message @BotFather, send /mybots (or /newbot), choose the bot and press API Token.', 'secret' => true, 'required' => true,
                        'config' => 'services.telegram.bot_token', 'rule' => '/\A\d{5,15}:[A-Za-z0-9_-]{30,60}\z/', 'message' => 'A bot token looks like 123456789:ABC… (numbers, a colon, then letters).'],
                ],
            ],
            'google_solar' => [
                'name' => 'Google roof data for Solar',
                'summary' => 'Size solar systems from Google\'s satellite view of each roof.',
                'benefits' => [
                    'Panel layouts that fit the actual roof, not a rule of thumb',
                    'Addresses checked and placed on the map',
                    'Works for staff analyses and the public calculator',
                ],
                'off' => 'Solar analyses use the quick estimate (a set amount per panel). Nothing else changes.',
                'console' => ['label' => 'Open Google Cloud credentials', 'url' => 'https://console.cloud.google.com/apis/credentials'],
                'page' => ['label' => 'Solar settings', 'href' => '/admin/solar/settings'],
                'fields' => [
                    ['key' => 'key', 'label' => 'API key', 'help' => 'In Google Cloud, turn on the Solar API and the Geocoding API, then create an API key under Credentials. Google bills these per request.', 'secret' => true, 'required' => true,
                        'config' => 'services.google_solar.key', 'rule' => '/\A[A-Za-z0-9_-]{30,60}\z/', 'message' => 'A Google API key is about 39 letters and numbers.'],
                ],
            ],
            'square' => [
                'name' => 'Card payments (Square)',
                'summary' => 'Customers pay invoices by card from the portal or the invoice link.',
                'benefits' => [
                    'A Pay by card button on unpaid invoices',
                    'Payments recorded on the invoice automatically, with the card brand and last digits',
                    'The money goes to your Square account',
                ],
                'off' => 'The Pay by card button disappears. Recorded payments stay.',
                'console' => ['label' => 'Open the Square developer dashboard', 'url' => 'https://developer.squareup.com/apps'],
                'page' => ['label' => 'Sales settings', 'href' => '/admin/sales/settings'],
                'fields' => [
                    ['key' => 'environment', 'label' => 'Mode', 'help' => 'Use Test first with the sandbox keys, then Live with the production keys.', 'secret' => false, 'required' => false,
                        'config' => 'services.square.environment', 'type' => 'select', 'options' => ['sandbox' => 'Test (sandbox)', 'production' => 'Live (real cards)']],
                    ['key' => 'application_id', 'label' => 'Application ID', 'help' => 'In your Square app, under Credentials.', 'secret' => false, 'required' => true,
                        'config' => 'services.square.application_id', 'rule' => '/\A(sandbox-)?sq0idp-[A-Za-z0-9_-]{10,60}\z/', 'message' => 'An application ID starts with sq0idp- (or sandbox-sq0idp-).'],
                    ['key' => 'location_id', 'label' => 'Location ID', 'help' => 'In your Square app, under Locations.', 'secret' => false, 'required' => true,
                        'config' => 'services.square.location_id', 'rule' => '/\A[A-Z0-9]{8,40}\z/', 'message' => 'A location ID is capital letters and numbers.'],
                    ['key' => 'access_token', 'label' => 'Access token', 'help' => 'In your Square app, under Credentials.', 'secret' => true, 'required' => true,
                        'config' => 'services.square.access_token', 'rule' => '/\A[A-Za-z0-9_-]{30,120}\z/', 'message' => 'That doesn\'t look like a Square access token.'],
                    ['key' => 'webhook_signature_key', 'label' => 'Webhook signature key', 'help' => 'In your Square app, under Webhooks, add a subscription to the address below for payment.created and payment.updated, then copy its signature key.', 'secret' => true, 'required' => false,
                        'config' => 'services.square.webhook_signature_key', 'rule' => '/\A[A-Za-z0-9_-]{10,120}\z/', 'message' => 'That doesn\'t look like a signature key.'],
                ],
            ],
            'google_signin' => [
                'name' => 'Sign in with Google',
                'summary' => 'Staff sign in with their Google account instead of a password.',
                'benefits' => [
                    'One click to sign in for staff with a Google Workspace or Gmail address',
                    'Works only for staff whose CRM email matches their Google email',
                ],
                'off' => 'The Continue with Google button disappears. Passwords and two-step codes keep working.',
                'console' => ['label' => 'Open Google Cloud credentials', 'url' => 'https://console.cloud.google.com/apis/credentials'],
                'page' => null,
                'fields' => [
                    ['key' => 'client_id', 'label' => 'Client ID', 'help' => 'Create an OAuth client ID of type Web application and add the redirect address below. It ends with .apps.googleusercontent.com.', 'secret' => false, 'required' => true,
                        'config' => 'services.google.client_id', 'rule' => '/\A[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com\z/', 'message' => 'A client ID ends with .apps.googleusercontent.com.'],
                    ['key' => 'client_secret', 'label' => 'Client secret', 'help' => 'Shown next to the client ID when you create it.', 'secret' => true, 'required' => true,
                        'config' => 'services.google.client_secret', 'rule' => '/\A[A-Za-z0-9_-]{20,80}\z/', 'message' => 'That doesn\'t look like a client secret.'],
                ],
            ],
            'facebook_leads' => [
                'name' => 'Facebook lead ads',
                'summary' => 'People who fill in your Facebook or Instagram lead ads become leads.',
                'benefits' => [
                    'New leads arrive within a minute of the form being sent',
                    'Each form can go to its own source and staff member (set on Web forms)',
                ],
                'off' => 'New Facebook leads stop arriving. Leads already in the CRM stay.',
                'console' => ['label' => 'Open Meta for Developers', 'url' => 'https://developers.facebook.com/apps/'],
                'page' => ['label' => 'Web forms', 'href' => '/admin/lead-forms'],
                'fields' => [
                    ['key' => 'app_secret', 'label' => 'App secret', 'help' => 'In your Meta app, under App settings > Basic.', 'secret' => true, 'required' => true,
                        'config' => 'services.facebook_leads.app_secret', 'rule' => '/\A[0-9a-f]{32}\z/', 'message' => 'An app secret is 32 letters and numbers.'],
                    ['key' => 'verify_token', 'label' => 'Verify token', 'help' => 'Any long phrase you make up. Type the same one in Meta when you add the webhook address below.', 'secret' => true, 'required' => true,
                        'config' => 'services.facebook_leads.verify_token', 'rule' => '/\A\S{16,120}\z/', 'message' => 'Use at least 16 characters with no spaces.'],
                    ['key' => 'page_access_token', 'label' => 'Page access token', 'help' => 'A long-lived token for your Facebook page with the leads_retrieval permission.', 'secret' => true, 'required' => true,
                        'config' => 'services.facebook_leads.page_access_token', 'rule' => '/\A[A-Za-z0-9]{40,400}\z/', 'message' => 'That doesn\'t look like a page access token.'],
                ],
            ],
        ];
    }

    /**
     * Puts the saved keys in place of the .env ones. Runs at boot (when the config is still the .env's) and after
     * each change; quietly does nothing before the table exists.
     */
    public static function apply(bool $booting = false): void
    {
        if ($booting) {
            self::$fromServer = [];
        }
        try {
            $saved = IntegrationCredential::query()->get()->keyBy('provider');
        } catch (Throwable) {
            return;
        }
        foreach (self::catalog() as $provider => $definition) {
            $values = $saved->get($provider)?->values ?? [];
            foreach ($definition['fields'] as $field) {
                if (! array_key_exists($field['config'], self::$fromServer)) {
                    self::$fromServer[$field['config']] = config($field['config']);
                }
                config([$field['config'] => self::$fromServer[$field['config']]]);
                if (isset($values[$field['key']]) && $values[$field['key']] !== '') {
                    config([$field['config'] => $values[$field['key']]]);
                }
            }
        }
        if ((string) config('services.square.webhook_url') === '') {
            config(['services.square.webhook_url' => rtrim((string) config('app.url'), '/').'/api/v1/public/webhooks/square']);
        }
    }

    /** True when the server .env (not this page) has a value for that config key. */
    public static function serverHas(string $config): bool
    {
        return (string) (array_key_exists($config, self::$fromServer) ? self::$fromServer[$config] : config($config)) !== '';
    }

    /** @return array<string, mixed> what the Add-ons page shows: never a secret's value */
    public static function present(string $provider, ?IntegrationCredential $saved): array
    {
        $definition = self::catalog()[$provider];
        $values = $saved?->values ?? [];
        $fields = [];
        $filled = 0;
        $required = 0;
        foreach ($definition['fields'] as $field) {
            $inCrm = isset($values[$field['key']]) && $values[$field['key']] !== '';
            $current = (string) config($field['config']);
            $set = $current !== '';
            $required += $field['required'] ? 1 : 0;
            $filled += $field['required'] && $set ? 1 : 0;
            $fields[] = [
                'key' => $field['key'], 'label' => $field['label'], 'help' => $field['help'], 'secret' => $field['secret'], 'required' => $field['required'],
                'type' => $field['type'] ?? 'text', 'options' => $field['options'] ?? null,
                'set' => $set, 'source' => $inCrm ? 'crm' : ($set ? 'server' : null),
                'value' => $field['secret'] ? null : ($set ? $current : null),
            ];
        }

        return [
            'key' => $provider,
            'name' => $definition['name'],
            'summary' => $definition['summary'],
            'benefits' => $definition['benefits'],
            'off' => $definition['off'],
            'console' => $definition['console'],
            'page' => $definition['page'],
            'status' => $filled === $required ? 'connected' : ($filled > 0 ? 'incomplete' : 'off'),
            'saved_in_crm' => $values !== [],
            'testable' => $provider !== 'google_signin',
            'fields' => $fields,
            'extra' => self::extra($provider),
            'updated_at' => $saved?->updated_at?->toIso8601String(),
            'updated_by' => $saved?->editor?->name,
        ];
    }

    /** @return array<string, string> addresses to copy into the provider's own settings */
    public static function extra(string $provider): array
    {
        $api = rtrim((string) config('app.url'), '/').'/api/v1/public/webhooks';

        return match ($provider) {
            'square' => ['webhook_url' => (string) config('services.square.webhook_url') ?: $api.'/square'],
            'google_signin' => ['redirect_uri' => GoogleSignInController::redirectUri()],
            'facebook_leads' => ['webhook_url' => $api.'/facebook-leads'],
            default => [],
        };
    }

    /**
     * Checks the keys with a harmless read-only request to the provider.
     *
     * @return array{ok: bool, message: string}
     */
    public static function test(string $provider): array
    {
        try {
            return match ($provider) {
                'twilio' => self::testTwilio(),
                'telegram' => self::testTelegram(),
                'google_solar' => self::testGoogleSolar(),
                'square' => self::testSquare(),
                'facebook_leads' => self::testFacebook(),
                default => ['ok' => false, 'message' => 'This one can\'t be tested from here. Try it from the sign-in page.'],
            };
        } catch (Throwable $error) {
            // The message can hold the request URL, which carries the key: log only the kind of error.
            Log::warning('Integration test failed', ['provider' => $provider, 'error' => $error::class]);

            return ['ok' => false, 'message' => 'The service couldn\'t be reached. Try again in a minute.'];
        }
    }

    public static function normalize(string $provider, string $key, string $value): ?string
    {
        if ($provider === 'twilio' && $key === 'from') {
            return PhoneNumber::normalize($value);
        }

        return $value;
    }

    private static function testTwilio(): array
    {
        $sid = (string) config('services.twilio.account_sid');
        $response = Http::timeout(10)->withBasicAuth($sid, (string) config('services.twilio.auth_token'))
            ->get(rtrim((string) config('services.twilio.api_base'), '/').'/2010-04-01/Accounts/'.rawurlencode($sid).'.json');
        if (! $response->successful()) {
            return ['ok' => false, 'message' => 'Twilio refused the Account SID and auth token. Copy them again from the console.'];
        }

        return ['ok' => true, 'message' => 'Connected to the Twilio account "'.($response->json('friendly_name') ?? $sid).'".'];
    }

    private static function testTelegram(): array
    {
        $response = Http::timeout(10)->get(rtrim((string) config('services.telegram.api_base'), '/').'/bot'.config('services.telegram.bot_token').'/getMe');
        if (! $response->successful() || $response->json('ok') !== true) {
            return ['ok' => false, 'message' => 'Telegram refused the bot token. Copy it again from @BotFather.'];
        }

        return ['ok' => true, 'message' => 'Connected to the bot @'.$response->json('result.username').'.'];
    }

    private static function testGoogleSolar(): array
    {
        $response = Http::timeout(10)->get(rtrim((string) config('services.google_solar.maps_base'), '/').'/maps/api/geocode/json', [
            'address' => '1600 Amphitheatre Parkway, Mountain View, CA', 'key' => (string) (config('services.google_solar.geocoding_key') ?: config('services.google_solar.key')),
        ]);
        $status = (string) $response->json('status');
        if ($status !== 'OK') {
            return ['ok' => false, 'message' => $status === 'REQUEST_DENIED'
                ? 'Google refused the key. Check that the Geocoding API and Solar API are turned on for it, and that billing is set up.'
                : 'Google answered "'.($status ?: 'no answer').'". Check the key in Google Cloud.'];
        }

        return ['ok' => true, 'message' => 'Google accepted the key.'];
    }

    private static function testSquare(): array
    {
        $base = config('services.square.environment') === 'production' ? 'https://connect.squareup.com' : 'https://connect.squareupsandbox.com';
        $response = Http::timeout(10)->withToken((string) config('services.square.access_token'))
            ->withHeaders(['Square-Version' => (string) config('services.square.version')])
            ->get($base.'/v2/locations/'.rawurlencode((string) config('services.square.location_id')));
        if ($response->status() === 401) {
            return ['ok' => false, 'message' => 'Square refused the access token. Check it matches the mode (Test or Live).'];
        }
        if (! $response->successful()) {
            return ['ok' => false, 'message' => 'Square couldn\'t find that location. Copy the location ID again.'];
        }

        return ['ok' => true, 'message' => 'Connected to the Square location "'.($response->json('location.name') ?? 'your location').'".'];
    }

    private static function testFacebook(): array
    {
        $response = Http::timeout(10)->get('https://graph.facebook.com/'.config('services.facebook_leads.graph_version', 'v25.0').'/me', [
            'access_token' => (string) config('services.facebook_leads.page_access_token'), 'fields' => 'id,name',
        ]);
        if (! $response->successful()) {
            return ['ok' => false, 'message' => 'Facebook refused the page access token. Create a new long-lived token.'];
        }

        return ['ok' => true, 'message' => 'Connected to the Facebook page "'.($response->json('name') ?? $response->json('id')).'".'];
    }
}
