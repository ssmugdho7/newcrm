<?php

namespace App\Support\Integrations;

use Anthropic\Core\Exceptions\AuthenticationException;
use Anthropic\Core\Exceptions\NotFoundException;
use Anthropic\Core\Exceptions\PermissionDeniedException;
use App\Http\Controllers\Api\V1\GoogleSignInController;
use App\Models\CrmSetting;
use App\Models\IntegrationCredential;
use App\Support\Bank\Plaid;
use App\Support\Bank\PlaidError;
use App\Support\Help\ClaudeClient;
use App\Support\Help\HelpAssistant;
use App\Support\Phone\PhoneNumber;
use App\Support\Phone\Twilio;
use App\Support\Phrases;
use Illuminate\Http\Client\Pool;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Throwable;

/**
 * The outside services the CRM can use, and their keys. A key typed in on the Add-ons page is saved encrypted
 * and replaces that whole service's keys from the server .env; a service with nothing saved here still uses the .env.
 * Secret values are write-only: the API only says whether one is saved.
 */
class Integrations
{
    /** Seconds a check may take. The Add-ons page waits 8 for its answer, so every check sends its requests at once. */
    private const TIMEOUT = 6;

    /** @var array<string, array<string, string>>|null the keys saved on the Add-ons page, by service, for this process */
    private static ?array $saved = null;

    /**
     * @return array<string, array{name: string, summary: string, benefits: list<string>, off: string, cost: string, next: string, console: array{label: string, url: string}, page: ?array{label: string, href: string}, fields: list<array{key: string, label: string, help: string, secret: bool, required: bool, config: string, type?: string, options?: array<string, string>, rule?: string, message?: string}>}>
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
                'cost' => 'Twilio bills monthly for the number and per text and call minute. About 15 minutes to set up.',
                'next' => 'Paste the two addresses below into your number\'s settings in Twilio, then choose who answers on Phone settings.',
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
                'cost' => 'Free. About 5 minutes to set up.',
                'next' => 'Choose the chats that get the alerts and the events to send.',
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
                'cost' => 'Google bills per address lookup and roof request after its monthly free credit. About 15 minutes to set up.',
                'next' => 'Run a solar analysis to see the roof data.',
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
                'cost' => 'Square takes a fee from each card payment; no monthly cost. About 20 minutes to set up.',
                'next' => 'Make a small test payment on an invoice before sending real ones.',
                'console' => ['label' => 'Open the Square developer dashboard', 'url' => 'https://developer.squareup.com/apps'],
                'page' => ['label' => 'Sales settings', 'href' => '/admin/sales/settings'],
                'fields' => [
                    ['key' => 'environment', 'label' => 'Mode', 'help' => 'Use Test first with the sandbox keys, then Live with the production keys.', 'secret' => false, 'required' => false,
                        'config' => 'services.square.environment', 'default' => 'sandbox', 'type' => 'select', 'options' => ['sandbox' => 'Test (sandbox)', 'production' => 'Live (real cards)']],
                    ['key' => 'application_id', 'label' => 'Application ID', 'help' => 'In your Square app, under Credentials.', 'secret' => false, 'required' => true,
                        'config' => 'services.square.application_id', 'rule' => '/\A(sandbox-sq0id[bp]|sq0idp)-[A-Za-z0-9_-]{10,60}\z/', 'message' => 'An application ID starts with sq0idp- (live) or sandbox-sq0idb- (test).'],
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
                'summary' => 'Staff and customers sign in with their Google account instead of a password.',
                'benefits' => [
                    'One click to sign in, for staff and for customers on the portal',
                    'Works only when the CRM email matches the Google email',
                ],
                'off' => 'The Continue with Google button disappears. Passwords and two-step codes keep working.',
                'cost' => 'Free. About 15 minutes to set up.',
                'next' => 'Try Continue with Google on the sign-in page.',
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
                'cost' => 'Free. About 30 minutes to set up, as Meta reviews the app\'s permissions.',
                'next' => 'Choose where each lead ad form\'s leads go on Web forms.',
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
            'plaid' => [
                'name' => 'Bank feeds (Plaid)',
                'summary' => 'Bring bank and card transactions into Accounting by themselves.',
                'benefits' => [
                    'New transactions arrive several times a day, ready to match to payments, expenses and checks',
                    'You sign in to the bank on Plaid\'s own page: the CRM never sees the bank password',
                    'Read-only: the CRM can\'t move money',
                ],
                'off' => 'No new transactions arrive; you can still upload statement files. What is already in the books stays. Disconnect each bank on Bank feeds first.',
                'cost' => 'Plaid\'s free Trial plan covers up to 10 bank sign-ins. After that it charges monthly for each one. About 20 minutes to set up.',
                'next' => 'Connect your bank on Bank feeds.',
                'console' => ['label' => 'Open the Plaid dashboard', 'url' => 'https://dashboard.plaid.com/developers/keys'],
                'page' => ['label' => 'Bank feeds', 'href' => '/admin/accounting/bank'],
                'fields' => [
                    ['key' => 'environment', 'label' => 'Mode', 'help' => 'Live works with your real bank. Test uses Plaid\'s made-up banks and its Sandbox secret.', 'secret' => false, 'required' => false,
                        'config' => 'services.plaid.environment', 'default' => 'production', 'type' => 'select', 'options' => ['production' => 'Live (real banks)', 'sandbox' => 'Test (sandbox)']],
                    ['key' => 'client_id', 'label' => 'Client ID', 'help' => 'In the Plaid dashboard, under Developers > Keys.', 'secret' => false, 'required' => true,
                        'config' => 'services.plaid.client_id', 'rule' => '/\A[0-9a-f]{24}\z/', 'message' => 'A Plaid client ID is 24 letters and numbers.'],
                    ['key' => 'secret', 'label' => 'Secret', 'help' => 'On the same page: the Production secret for Live, or the Sandbox secret for Test.', 'secret' => true, 'required' => true,
                        'config' => 'services.plaid.secret', 'rule' => '/\A[0-9a-f]{30}\z/', 'message' => 'A Plaid secret is 30 letters and numbers.'],
                ],
            ],
            'anthropic' => [
                'name' => 'AI assistant (Claude)',
                'summary' => 'Smarter answers from the Help button, and voice commands that understand unclear sentences.',
                'benefits' => [
                    'Staff ask in their own words, in any language, and get the steps for their question',
                    'Follow-up questions work, and answers fit what each person\'s account can open',
                    'Voice commands the built-in rules aren\'t sure about are worked out from what was said',
                    'It can\'t look up customers, invoices or any other record, and voice still can\'t delete, send, pay or approve',
                ],
                'off' => 'The Help button answers from the built-in guides, and voice commands follow their own rules. Both are free.',
                'cost' => 'Anthropic bills each question and each unclear voice command from prepaid credit: roughly 1 to 8 cents each with Best answers, well under a cent with Lowest cost. Clear voice commands stay free. About 10 minutes to set up.',
                'next' => 'Press the Help button at the bottom right of any staff page and ask a question, or press the microphone and speak.',
                'console' => ['label' => 'Open the Claude Console', 'url' => 'https://platform.claude.com/settings/keys'],
                'page' => null,
                'fields' => [
                    ['key' => 'model', 'label' => 'Answers', 'help' => 'Best answers uses Claude Opus 5.6. Lowest cost uses Claude Haiku 5.5, which is quicker but can miss details.', 'secret' => false, 'required' => false,
                        'config' => 'services.anthropic.model', 'default' => HelpAssistant::BEST, 'type' => 'select', 'options' => [HelpAssistant::BEST => 'Best answers', HelpAssistant::CHEAPEST => 'Lowest cost']],
                    ['key' => 'api_key', 'label' => 'API key', 'help' => 'Sign up with a company email, add a payment method under Billing, then press Create key under API keys. Set a monthly spend limit there too.', 'secret' => true, 'required' => true,
                        'config' => 'services.anthropic.api_key', 'rule' => '/\Ask-ant-(?!admin)[A-Za-z0-9_-]{20,200}\z/', 'message' => 'A Claude API key starts with sk-ant- (an admin key won\'t work here).'],
                ],
            ],
        ];
    }

    /**
     * The value the CRM uses for one of the services' config keys (such as services.twilio.auth_token).
     * A service saved on the Add-ons page uses only its saved keys, so keys from two accounts never mix;
     * otherwise the server .env applies. Keys are never written into the config, so `config:cache` can't copy them.
     */
    public static function value(string $config, mixed $default = null): mixed
    {
        foreach (self::catalog() as $provider => $definition) {
            foreach ($definition['fields'] as $field) {
                if ($field['config'] !== $config) {
                    continue;
                }
                $saved = self::saved()[$provider] ?? null;
                if ($saved === null) {
                    return config($config, $default);
                }

                return $saved[$field['key']] ?? ($field['default'] ?? '');
            }
        }

        return config($config, $default);
    }

    /** True when the server .env (not this page) has a value for that config key. */
    public static function serverHas(string $config): bool
    {
        return (string) config($config) !== '';
    }

    /** Forgets the keys read in this process, after a change. */
    public static function forget(): void
    {
        self::$saved = null;
    }

    /**
     * @return array<string, array<string, string>> saved keys by service. A service whose keys can't be decrypted
     *                                              (APP_KEY changed) counts as not saved, instead of breaking every request.
     */
    public static function saved(): array
    {
        if (self::$saved !== null) {
            return self::$saved;
        }
        $saved = [];
        try {
            $rows = DB::table('integration_credentials')->get(['provider', 'values']);
        } catch (Throwable) {
            return [];
        }
        foreach ($rows as $row) {
            try {
                $values = json_decode(Crypt::decryptString((string) $row->values), true, 4, JSON_THROW_ON_ERROR);
                $saved[$row->provider] = is_array($values) ? array_map('strval', $values) : [];
            } catch (Throwable) {
                Log::warning('Saved integration keys could not be decrypted', ['provider' => $row->provider]);
            }
        }

        return self::$saved = $saved;
    }

    /** @return array<string, mixed> what the Add-ons page shows: never a secret's value */
    public static function present(string $provider, ?IntegrationCredential $saved): array
    {
        $definition = self::catalog()[$provider];
        $values = self::saved()[$provider] ?? [];
        $fields = [];
        $filled = 0;
        $required = 0;
        foreach ($definition['fields'] as $field) {
            $inCrm = isset($values[$field['key']]) && $values[$field['key']] !== '';
            $current = (string) self::value($field['config']);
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

        $last = self::lastChecks()[$provider] ?? null;

        return [
            'key' => $provider,
            'name' => $definition['name'],
            'summary' => $definition['summary'],
            'benefits' => $definition['benefits'],
            'off' => $definition['off'],
            'console' => $definition['console'],
            'page' => $definition['page'],
            'status' => $filled === $required ? 'connected' : ($filled > 0 ? 'incomplete' : 'off'),
            'saved_in_crm' => isset(self::saved()[$provider]),
            'cost' => $definition['cost'],
            'next' => $definition['next'],
            'fields' => $fields,
            'extra' => self::extra($provider),
            'updated_at' => $saved?->updated_at?->toIso8601String(),
            'updated_by' => $saved?->editor?->name,
            'last_check' => $last === null ? null : ['message' => Phrases::error($last['message'] ?? null)] + $last,
        ];
    }

    /**
     * The latest check of each service (daily check or Test connection), kept so the card can say when it last
     * worked and so admins are told once, not every day, when one stops working.
     *
     * @return array<string, array{ok: bool, message: string, checked_at: string, failing_since: ?string, alerted_at: ?string}>
     */
    public static function lastChecks(): array
    {
        $checks = CrmSetting::read('integration_checks', []);

        return is_array($checks) ? $checks : [];
    }

    /**
     * Remembers a check's answer. Returns true when admins should be told: the service turned the keys down,
     * or couldn't be reached on two checks in a row, and nobody was told in the last week.
     *
     * An admin who pressed Test connection or saved keys has already seen the answer, so those pass $mayAlert false.
     *
     * @param  array{ok: bool, refused: bool, message: string}  $result
     */
    public static function recordCheck(string $provider, array $result, bool $mayAlert = true): bool
    {
        $checks = self::lastChecks();
        $before = $checks[$provider] ?? null;
        $now = now();
        $failingSince = $result['ok'] ? null : ($before !== null && ! $before['ok'] ? ($before['failing_since'] ?? $before['checked_at']) : $now->toIso8601String());
        $alertedAt = $result['ok'] ? null : ($before['alerted_at'] ?? null);
        $alert = $mayAlert && ! $result['ok'] && ($result['refused'] || ($before !== null && ! $before['ok']))
            && ($alertedAt === null || Carbon::parse($alertedAt)->lt($now->copy()->subDays(7)));
        $checks[$provider] = [
            'ok' => $result['ok'],
            'message' => Str::limit($result['message'], 250),
            'checked_at' => $now->toIso8601String(),
            'failing_since' => $failingSince,
            'alerted_at' => $alert ? $now->toIso8601String() : $alertedAt,
        ];
        CrmSetting::write('integration_checks', $checks, null);

        return $alert;
    }

    /** Forgets a service's check history, after its keys change or are removed. */
    public static function clearCheck(string $provider): void
    {
        $checks = self::lastChecks();
        if (isset($checks[$provider])) {
            unset($checks[$provider]);
            CrmSetting::write('integration_checks', $checks, null);
        }
    }

    /** @return array<string, string> addresses to copy into the provider's own settings */
    public static function extra(string $provider): array
    {
        $api = rtrim((string) config('app.url'), '/').'/api/v1/public/webhooks';

        return match ($provider) {
            'square' => ['webhook_url' => self::squareWebhookUrl()],
            'twilio' => ['voice_url' => Twilio::webhookUrl('voice/incoming'), 'sms_url' => Twilio::webhookUrl('sms')],
            'google_signin' => ['redirect_uri' => GoogleSignInController::redirectUri()],
            'facebook_leads' => ['webhook_url' => $api.'/facebook-leads'],
            default => [],
        };
    }

    public static function squareWebhookUrl(): string
    {
        return (string) config('services.square.webhook_url') ?: rtrim((string) config('app.url'), '/').'/api/v1/public/webhooks/square';
    }

    /**
     * Checks the keys with a harmless read-only request to the provider.
     *
     * @return array{ok: bool, refused: bool, message: string} refused = the service answered and turned the keys down
     */
    public static function test(string $provider): array
    {
        try {
            return match ($provider) {
                'twilio' => self::testTwilio(),
                'telegram' => self::testTelegram(),
                'google_solar' => self::testGoogleSolar(),
                'square' => self::testSquare(),
                'plaid' => self::testPlaid(),
                'anthropic' => self::testAnthropic(),
                'facebook_leads' => self::testFacebook(),
                'google_signin' => self::testGoogleSignIn(),
                default => self::answer(false, 'This service has no check.', false),
            };
        } catch (Throwable $error) {
            // The message can hold the request URL, which carries the key: log only the kind of error.
            Log::warning('Integration test failed', ['provider' => $provider, 'error' => $error::class]);

            return self::unreachable();
        }
    }

    /**
     * Tests keys that aren't saved yet.
     *
     * @param  array<string, string>  $values
     * @return array{ok: bool, refused: bool, message: string}
     */
    public static function testWith(string $provider, array $values): array
    {
        $before = self::saved();
        self::$saved = [$provider => $values] + $before;
        try {
            return self::test($provider);
        } finally {
            self::$saved = $before;
        }
    }

    /**
     * A key set that can't work together, such as sandbox keys in live mode.
     *
     * @param  array<string, string>  $values
     * @return array{0: string, 1: string}|null the field and the message
     */
    public static function mismatch(string $provider, array $values): ?array
    {
        if ($provider === 'square' && isset($values['application_id'])) {
            $sandbox = str_starts_with($values['application_id'], 'sandbox-');
            if ($sandbox !== (($values['environment'] ?? 'sandbox') === 'sandbox')) {
                return ['environment', $sandbox ? 'These are test (sandbox) keys: choose Test mode, or copy the production keys.' : 'These are live keys: choose Live mode, or copy the sandbox keys.'];
            }
        }

        return null;
    }

    public static function normalize(string $provider, string $key, string $value): ?string
    {
        if ($provider === 'twilio' && $key === 'from') {
            return PhoneNumber::normalize($value);
        }

        return $value;
    }

    /** @return array{ok: bool, refused: bool, message: string} */
    private static function answer(bool $ok, string $message, bool $refused = true): array
    {
        return ['ok' => $ok, 'refused' => ! $ok && $refused, 'message' => $message];
    }

    /** @return array{ok: bool, refused: bool, message: string} */
    private static function unreachable(): array
    {
        return self::answer(false, 'The service couldn\'t be reached to check the keys. Try Test connection in a minute.', false);
    }

    private static function testAnthropic(): array
    {
        $model = HelpAssistant::model();
        try {
            // Looking a model up is free; it doesn't show whether the account has credit left.
            app(ClaudeClient::class)->make(self::TIMEOUT)->models->retrieve($model);
        } catch (AuthenticationException|PermissionDeniedException) {
            return self::answer(false, 'Claude refused the API key. Create a new one in the Claude Console and paste it here.');
        } catch (NotFoundException) {
            return self::answer(false, 'The key works, but this Claude account can\'t use that model. Choose the other kind of answers.');
        }

        return self::answer(true, 'Claude accepted the key. Make sure the account has credit under Billing, then ask the Help button a question.');
    }

    private static function testTwilio(): array
    {
        $sid = (string) self::value('services.twilio.account_sid');
        $token = (string) self::value('services.twilio.auth_token');
        $number = (string) self::value('services.twilio.from');
        $account = rtrim((string) config('services.twilio.api_base'), '/').'/2010-04-01/Accounts/'.rawurlencode($sid);
        // Both at once, so the answer arrives before the Add-ons page stops waiting.
        [$response, $numbers] = self::together(fn (Pool $pool) => [
            $pool->timeout(self::TIMEOUT)->withBasicAuth($sid, $token)->get($account.'.json'),
            $pool->timeout(self::TIMEOUT)->withBasicAuth($sid, $token)->get($account.'/IncomingPhoneNumbers.json', ['PhoneNumber' => $number]),
        ]);
        if ($response->serverError()) {
            return self::unreachable();
        }
        if (! $response->successful()) {
            return self::answer(false, 'Twilio refused the Account SID and auth token. Copy them again from the console.');
        }
        $connected = 'Connected to the Twilio account "'.($response->json('friendly_name') ?? $sid).'". ';
        if (! $numbers->successful()) {
            return self::answer(true, $connected.'Twilio didn\'t say where calls and texts to '.$number.' go. Press Test connection again in a minute.');
        }
        if ($numbers->json('incoming_phone_numbers') === []) {
            return self::answer(false, 'The number '.$number.' isn\'t in this Twilio account. Copy it from Phone Numbers > Active numbers.');
        }
        $details = (array) $numbers->json('incoming_phone_numbers.0');
        $calls = self::reachesUs($details, 'voice', 'voice/incoming');
        $texts = self::reachesUs($details, 'sms', 'sms');

        return self::answer(true, $connected.match (true) {
            $calls && $texts => 'Calls and texts to '.$number.' already come to this CRM.',
            $calls => 'Calls to '.$number.' come to this CRM, but texts still go elsewhere until you paste the messaging address below into the number\'s settings in Twilio.',
            $texts => 'Texts to '.$number.' come to this CRM, but calls still go elsewhere until you paste the voice address below into the number\'s settings in Twilio.',
            default => 'Calls and texts to '.$number.' still go elsewhere until you paste the two addresses below into the number\'s settings in Twilio.',
        });
    }

    /**
     * Whether a Twilio number sends its calls ("voice") or texts ("sms") here. A TwiML app set on the number
     * wins over its address, so the address alone isn't proof.
     *
     * @param  array<string, mixed>  $number
     */
    private static function reachesUs(array $number, string $kind, string $path): bool
    {
        return (string) ($number[$kind.'_application_sid'] ?? '') === '' && ($number[$kind.'_url'] ?? null) === Twilio::webhookUrl($path);
    }

    /**
     * Sends requests at the same time. A request that got no answer throws, like a single one does.
     *
     * @return list<Response>
     */
    private static function together(callable $requests): array
    {
        $answers = array_values(Http::pool($requests));
        foreach ($answers as $answer) {
            if ($answer instanceof Throwable) {
                throw $answer;
            }
        }

        return $answers;
    }

    private static function testPlaid(): array
    {
        try {
            // Any one bank from Plaid's list: proves the keys without touching an account.
            Plaid::call('/institutions/get', ['count' => 1, 'offset' => 0, 'country_codes' => ['US']], self::TIMEOUT);
        } catch (PlaidError $error) {
            return match ($error->plaidCode) {
                'INVALID_API_KEYS' => self::answer(false, 'Plaid refused the client ID and secret. Copy them again, and check that the secret is the '.(Plaid::sandbox() ? 'Sandbox' : 'Production').' one.'),
                'UNAUTHORIZED_ENVIRONMENT' => self::answer(false, 'This Plaid account can\'t use Live mode yet. Finish the Production access request in the Plaid dashboard.'),
                default => self::unreachable(),
            };
        }

        return self::answer(true, Plaid::sandbox() ? 'Connected to Plaid in test mode, with made-up banks.' : 'Connected to Plaid.');
    }

    /** @return array{ok: bool, refused: bool, message: string} */
    private static function testTelegram(): array
    {
        $response = Http::timeout(self::TIMEOUT)->get(rtrim((string) config('services.telegram.api_base'), '/').'/bot'.self::value('services.telegram.bot_token').'/getMe');
        if ($response->serverError()) {
            return self::unreachable();
        }
        if (! $response->successful() || $response->json('ok') !== true) {
            return self::answer(false, 'Telegram refused the bot token. Copy it again from @BotFather.');
        }

        return self::answer(true, 'Connected to the bot @'.$response->json('result.username').'.');
    }

    private static function testGoogleSolar(): array
    {
        $key = (string) self::value('services.google_solar.key');
        [$geocode, $roof] = self::together(fn (Pool $pool) => [
            $pool->timeout(self::TIMEOUT)->get(rtrim((string) config('services.google_solar.maps_base'), '/').'/maps/api/geocode/json', [
                'address' => '1600 Amphitheatre Parkway, Mountain View, CA', 'key' => (string) (self::value('services.google_solar.geocoding_key') ?: $key),
            ]),
            $pool->timeout(self::TIMEOUT)->get(rtrim((string) config('services.google_solar.solar_base'), '/').'/v1/buildingInsights:findClosest', [
                'location.latitude' => 37.4220, 'location.longitude' => -122.0841, 'requiredQuality' => 'BASE', 'key' => $key,
            ]),
        ]);
        if ($geocode->serverError()) {
            return self::unreachable();
        }
        $status = (string) $geocode->json('status');
        if ($status !== 'OK') {
            return self::answer(false, $status === 'REQUEST_DENIED'
                ? 'Google refused the key for address lookups. Turn on the Geocoding API for it, and check that billing is set up.'
                : 'Google answered "'.($status ?: 'no answer').'" to an address lookup. Check the key in Google Cloud.');
        }
        if ($roof->serverError()) {
            return self::unreachable();
        }
        if ($roof->status() === 403 || $roof->status() === 400) {
            return self::answer(false, 'Google refused the key for roof data. Turn on the Solar API for it in Google Cloud.');
        }

        return self::answer(true, 'Google accepted the key for address lookups and roof data.');
    }

    private static function testSquare(): array
    {
        $base = self::value('services.square.environment') === 'production' ? 'https://connect.squareup.com' : 'https://connect.squareupsandbox.com';
        $response = Http::timeout(self::TIMEOUT)->withToken((string) self::value('services.square.access_token'))
            ->withHeaders(['Square-Version' => (string) config('services.square.version')])
            ->get($base.'/v2/locations/'.rawurlencode((string) self::value('services.square.location_id')));
        if ($response->serverError()) {
            return self::unreachable();
        }
        if ($response->status() === 401) {
            return self::answer(false, 'Square refused the access token. Check it belongs to the chosen mode (Test or Live).');
        }
        if (! $response->successful()) {
            return self::answer(false, 'Square couldn\'t find that location. Copy the location ID again.');
        }

        return self::answer(true, 'Connected to the Square location "'.($response->json('location.name') ?? 'your location').'".');
    }

    private static function testFacebook(): array
    {
        $token = (string) self::value('services.facebook_leads.page_access_token');
        $response = Http::timeout(self::TIMEOUT)->get('https://graph.facebook.com/'.config('services.facebook_leads.graph_version', 'v25.0').'/me', [
            'access_token' => $token, 'fields' => 'id,name',
            // Facebook refuses the call when the app secret isn't the one of the app that made the token.
            'appsecret_proof' => hash_hmac('sha256', $token, (string) self::value('services.facebook_leads.app_secret')),
        ]);
        if ($response->serverError()) {
            return self::unreachable();
        }
        if (! $response->successful()) {
            return self::answer(false, str_contains((string) $response->json('error.message'), 'appsecret_proof')
                ? 'The app secret doesn\'t belong to the app that made this page access token. Copy both from the same Meta app.'
                : 'Facebook refused the page access token. Create a new long-lived token.');
        }

        return self::answer(true, 'Connected to the Facebook page "'.($response->json('name') ?? $response->json('id')).'".');
    }

    /** Sends a made-up sign-in code: Google checks the client first, so the kind of refusal says whether the keys are right. */
    private static function testGoogleSignIn(): array
    {
        $response = Http::asForm()->timeout(self::TIMEOUT)->post(GoogleSignInController::TOKEN_URL, [
            'code' => 'connection-check', 'grant_type' => 'authorization_code',
            'client_id' => (string) self::value('services.google.client_id'),
            'client_secret' => (string) self::value('services.google.client_secret'),
            'redirect_uri' => GoogleSignInController::redirectUri(),
        ]);

        return match ($response->json('error')) {
            'invalid_grant' => self::answer(true, 'Google accepted the client ID and secret.'),
            'redirect_uri_mismatch' => self::answer(false, 'Google knows these keys, but not this CRM\'s address. Add the redirect address below to the client in Google, wait a few minutes and try again.'),
            'invalid_client', 'unauthorized_client' => self::answer(false, 'Google refused the client ID and secret. Copy both again from the same client.'),
            default => self::unreachable(),
        };
    }
}
