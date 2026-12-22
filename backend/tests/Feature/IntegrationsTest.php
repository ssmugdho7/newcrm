<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\IntegrationCredential;
use App\Models\User;
use App\Support\Integrations\Integrations;
use App\Support\Phone\Twilio;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class IntegrationsTest extends TestCase
{
    use RefreshDatabase;

    /** A made-up Account SID, built so secret scanners don't take it for a real one. */
    private const SID = 'AC'.'0123456789abcdef'.'0123456789abcdef';

    private const TOKEN = 'fedcba9876543210fedcba9876543210';

    private const BOT = '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw1';

    protected function setUp(): void
    {
        parent::setUp();
        Integrations::forget();
    }

    protected function tearDown(): void
    {
        Integrations::forget();
        parent::tearDown();
    }

    private function as(User $user): static
    {
        Sanctum::actingAs($user);

        return $this;
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_only_administrators_see_the_services_and_secrets_never_come_back(): void
    {
        Http::fake([
            'api.twilio.com/2010-04-01/Accounts/*/IncomingPhoneNumbers.json*' => Http::response(['incoming_phone_numbers' => [['voice_url' => 'https://elsewhere.test/voice']]]),
            'api.twilio.com/2010-04-01/Accounts/*' => Http::response(['friendly_name' => 'Smart Choice']),
        ]);
        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['phone.use', 'solar.manage']]);
        $this->as($staff)->getJson('/api/v1/integrations')->assertForbidden();
        $this->as($staff)->putJson('/api/v1/integrations/twilio', ['current_password' => 'password', 'account_sid' => self::SID])->assertForbidden();

        $admin = $this->admin();
        $list = $this->as($admin)->getJson('/api/v1/integrations')->assertOk();
        $this->assertSame(['twilio', 'telegram', 'google_solar', 'square', 'google_signin', 'facebook_leads', 'plaid', 'anthropic'], array_column($list->json('data'), 'key'));
        $this->assertSame(['off', 'off'], [$list->json('data.0.status'), $list->json('data.3.status')]);
        $this->assertNotEmpty($list->json('data.0.benefits'));
        $this->assertNotEmpty($list->json('data.0.cost'));
        $this->assertStringEndsWith('/sms', $list->json('data.0.extra.sms_url'));
        $this->assertStringEndsWith('/auth/google/callback', $list->json('data.4.extra.redirect_uri'));
        $this->as($admin)->putJson('/api/v1/integrations/nope', ['current_password' => 'password'])->assertNotFound();

        $this->as($admin)->putJson('/api/v1/integrations/twilio', ['current_password' => 'password', 'account_sid' => 'nope', 'auth_token' => self::TOKEN, 'from' => '813 555 0100'])
            ->assertUnprocessable()->assertJsonValidationErrors('account_sid');
        $this->as($admin)->putJson('/api/v1/integrations/twilio', ['current_password' => 'password', 'account_sid' => self::SID])
            ->assertUnprocessable()->assertJsonValidationErrors(['auth_token', 'from']);
        $this->assertFalse(Twilio::enabled());

        $saved = $this->as($admin)->putJson('/api/v1/integrations/twilio', ['current_password' => 'password', 'account_sid' => self::SID, 'auth_token' => self::TOKEN, 'from' => '(813) 555-0100'])->assertOk();
        $this->assertSame('connected', $saved->json('data.status'));
        $this->assertTrue($saved->json('check.ok'));
        $this->assertStringContainsString('still go elsewhere', $saved->json('check.message'));
        $this->assertStringNotContainsString(self::TOKEN, $saved->getContent());
        $this->assertSame([true, 'crm', null], [$saved->json('data.fields.1.set'), $saved->json('data.fields.1.source'), $saved->json('data.fields.1.value')]);
        $this->assertSame('+18135550100', $saved->json('data.fields.2.value'));
        $this->assertSame($admin->name, $saved->json('data.updated_by'));
        $this->assertTrue(Twilio::enabled());
        $this->assertStringNotContainsString(self::TOKEN, (string) DB::table('integration_credentials')->value('values'));
        // Keys never go into the config, so `config:cache` can't write them to a plain file.
        $this->assertNotSame(self::TOKEN, config('services.twilio.auth_token'));

        // A blank secret keeps the saved one; the plain values can change.
        $this->as($admin)->putJson('/api/v1/integrations/twilio', ['current_password' => 'password', 'account_sid' => self::SID, 'auth_token' => '', 'from' => '+1 727 555 0199'])->assertOk();
        Integrations::forget();
        $this->assertSame(self::TOKEN, Integrations::value('services.twilio.auth_token'));
        $this->assertSame('+17275550199', Integrations::value('services.twilio.from'));
        $this->assertStringNotContainsString(self::TOKEN, $this->as($admin)->getJson('/api/v1/integrations')->getContent());

        // Keys that can't be read any more (APP_KEY changed) count as not saved instead of breaking requests.
        DB::table('integration_credentials')->update(['values' => 'not-encrypted']);
        Integrations::forget();
        $this->assertFalse(Twilio::enabled());
        $this->as($admin)->getJson('/api/v1/integrations')->assertOk()->assertJsonPath('data.0.status', 'off');
    }

    public function test_saving_or_removing_keys_asks_for_the_admins_password_again(): void
    {
        Http::fake(['api.telegram.org/*' => Http::response(['ok' => true, 'result' => ['username' => 'SmartChoiceBot']])]);
        $admin = $this->admin();
        $this->as($admin)->putJson('/api/v1/integrations/telegram', ['bot_token' => self::BOT])
            ->assertUnprocessable()->assertJsonValidationErrors(['current_password' => 'Enter your CRM password to confirm.']);
        $this->as($admin)->putJson('/api/v1/integrations/telegram', ['current_password' => 'wrong-password', 'bot_token' => 'nope'])
            ->assertUnprocessable()->assertJsonValidationErrors(['current_password' => 'That password is incorrect.', 'bot_token']);
        Http::assertNothingSent();
        $this->assertSame(0, IntegrationCredential::query()->count());

        // An imported admin who hasn't signed in with a password yet can confirm with the old CRM password.
        $imported = User::factory()->create(['role' => UserRole::Admin, 'legacy_password_hash' => password_hash('old-crm-pass', PASSWORD_BCRYPT)]);
        $this->as($imported)->putJson('/api/v1/integrations/telegram', ['current_password' => 'old-crm-pass', 'bot_token' => self::BOT])->assertOk();

        $this->as($admin)->deleteJson('/api/v1/integrations/telegram', ['confirmation' => 'DELETE'])->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $this->as($admin)->deleteJson('/api/v1/integrations/telegram', ['confirmation' => 'DELETE', 'current_password' => 'nope'])->assertUnprocessable();
        $this->assertSame(1, IntegrationCredential::query()->count());
        $this->as($admin)->deleteJson('/api/v1/integrations/telegram', ['confirmation' => 'DELETE', 'current_password' => 'password'])->assertNoContent();
    }

    public function test_the_daily_check_tells_admins_once_when_a_service_stops_accepting_its_keys(): void
    {
        $working = true;
        Http::fake(function () use (&$working) {
            return $working ? Http::response(['ok' => true, 'result' => ['username' => 'SmartChoiceBot']]) : Http::response(['ok' => false], 401);
        });
        $admin = $this->admin();
        $other = $this->admin();
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $this->as($admin)->putJson('/api/v1/integrations/telegram', ['current_password' => 'password', 'bot_token' => self::BOT])->assertOk();

        $this->artisan('crm:check-integrations')->assertSuccessful();
        $this->assertSame(0, CrmNotification::query()->count());
        $this->assertTrue(Integrations::lastChecks()['telegram']['ok']);

        $working = false;
        $this->artisan('crm:check-integrations')->assertSuccessful();
        $this->assertEqualsCanonicalizing([$admin->id, $other->id], CrmNotification::query()->where('kind', 'integration')->pluck('user_id')->all());
        $this->assertSame('Telegram alerts stopped working', CrmNotification::query()->value('title'));
        $card = $this->as($admin)->getJson('/api/v1/integrations')->json('data.1.last_check');
        $this->assertFalse($card['ok']);
        $this->assertNotNull($card['failing_since']);

        // Still broken the next day: no second notice within the week.
        $this->artisan('crm:check-integrations')->assertSuccessful();
        $this->assertSame(2, CrmNotification::query()->count());
        $this->travel(8)->days();
        $this->artisan('crm:check-integrations')->assertSuccessful();
        $this->assertSame(4, CrmNotification::query()->count());
        $this->assertSame(0, CrmNotification::query()->where('user_id', $staff->id)->count());

        // Fixed: the history clears, and a later failure is reported again.
        $working = true;
        $this->artisan('crm:check-integrations')->assertSuccessful();
        $this->assertTrue(Integrations::lastChecks()['telegram']['ok']);
        $this->assertNull(Integrations::lastChecks()['telegram']['alerted_at']);

        // Test connection records the answer for the card but doesn't send notices: the admin is looking at it.
        $working = false;
        $this->as($admin)->postJson('/api/v1/integrations/telegram/test')->assertOk()->assertJsonPath('data.ok', false);
        $this->assertSame(4, CrmNotification::query()->count());
        $this->assertFalse(Integrations::lastChecks()['telegram']['ok']);

        $this->as($admin)->deleteJson('/api/v1/integrations/telegram', ['confirmation' => 'DELETE', 'current_password' => 'password'])->assertNoContent();
        $this->assertArrayNotHasKey('telegram', Integrations::lastChecks());
    }

    public function test_keys_the_service_turns_down_are_not_saved_and_sets_never_mix(): void
    {
        $accepted = false;
        Http::fake(function () use (&$accepted) {
            return $accepted ? Http::response(['ok' => true, 'result' => ['username' => 'SmartChoiceBot']]) : Http::response(['ok' => false], 401);
        });
        $admin = $this->admin();
        $this->as($admin)->postJson('/api/v1/integrations/telegram/test')->assertOk()->assertJsonPath('data.ok', false);

        $this->as($admin)->putJson('/api/v1/integrations/telegram', ['current_password' => 'password', 'bot_token' => self::BOT])
            ->assertUnprocessable()->assertJsonValidationErrors('keys');
        $this->assertSame(0, IntegrationCredential::query()->count());
        $this->assertFalse(TelegramAlerts::configured());

        $accepted = true;
        $this->as($admin)->putJson('/api/v1/integrations/telegram', ['current_password' => 'password', 'bot_token' => self::BOT])->assertOk()
            ->assertJsonPath('data.status', 'connected')->assertJsonPath('check.message', 'Connected to the bot @SmartChoiceBot.');
        $this->assertTrue(TelegramAlerts::configured());
        $this->as($admin)->postJson('/api/v1/integrations/telegram/test')->assertOk()->assertJsonPath('data.ok', true);

        $this->as($admin)->deleteJson('/api/v1/integrations/telegram', ['current_password' => 'password', 'confirmation' => 'delete'])->assertUnprocessable();
        $this->as($admin)->deleteJson('/api/v1/integrations/telegram', ['current_password' => 'password', 'confirmation' => 'DELETE'])->assertNoContent();
        $this->assertFalse(TelegramAlerts::configured());
        $this->assertSame(0, IntegrationCredential::query()->count());

        // Square: test keys in live mode are caught before anything is sent.
        $this->as($admin)->putJson('/api/v1/integrations/square', ['current_password' => 'password', 'environment' => 'production', 'application_id' => 'sandbox-sq0idb-abcdefghijklmnop',
            'location_id' => 'L1234567890', 'access_token' => 'EAAAabcdefghijklmnopqrstuvwxyz0123456789'])
            ->assertUnprocessable()->assertJsonValidationErrors('environment');

        // A key in the server file shows as set there, but a set saved here is complete on its own.
        config(['services.google.client_id' => '1234-abc.apps.googleusercontent.com']);
        $this->getJson('/api/v1/public/google-sign-in')->assertOk()->assertJsonPath('data.client_id', null);
        $list = $this->as($admin)->getJson('/api/v1/integrations')->json('data.4');
        $this->assertSame(['incomplete', 'server'], [$list['status'], $list['fields'][0]['source']]);
        $this->as($admin)->putJson('/api/v1/integrations/google_signin', ['current_password' => 'password', 'client_secret' => 'GOCSPX-abcdefghijklmnopqrstu'])
            ->assertUnprocessable()->assertJsonValidationErrors('client_id');
        $this->as($admin)->putJson('/api/v1/integrations/google_signin', ['current_password' => 'password', 'client_id' => '5678-xyz.apps.googleusercontent.com', 'client_secret' => 'GOCSPX-abcdefghijklmnopqrstu'])
            ->assertOk()->assertJsonPath('data.status', 'connected');
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/public/google-sign-in')->assertOk()->assertJsonPath('data.client_id', '5678-xyz.apps.googleusercontent.com');
    }

    public function test_twilio_says_separately_where_calls_and_texts_go(): void
    {
        $number = [];
        $numbersStatus = 200;
        Http::fake([
            'api.twilio.com/2010-04-01/Accounts/*/IncomingPhoneNumbers.json*' => function () use (&$number, &$numbersStatus) {
                return Http::response(['incoming_phone_numbers' => $number === [] ? [] : [$number]], $numbersStatus);
            },
            'api.twilio.com/2010-04-01/Accounts/*' => Http::response(['friendly_name' => 'Smart Choice']),
        ]);
        $admin = $this->admin();
        $number = ['voice_url' => Twilio::webhookUrl('voice/incoming'), 'sms_url' => 'https://old.test/sms'];
        $saved = $this->as($admin)->putJson('/api/v1/integrations/twilio', ['current_password' => 'password', 'account_sid' => self::SID, 'auth_token' => self::TOKEN, 'from' => '+18135550100'])->assertOk();
        $this->assertStringContainsString('texts still go elsewhere', $saved->json('check.message'));

        $message = fn (): string => $this->as($admin)->postJson('/api/v1/integrations/twilio/test')->assertOk()->json('data.message');
        $number = ['voice_url' => 'https://old.test/voice', 'sms_url' => Twilio::webhookUrl('sms')];
        $this->assertStringContainsString('calls still go elsewhere', $message());
        $number = ['voice_url' => Twilio::webhookUrl('voice/incoming'), 'sms_url' => Twilio::webhookUrl('sms')];
        $this->assertStringContainsString('already come to this CRM', $message());
        // A TwiML app on the number wins over its address.
        $number['sms_application_sid'] = 'AP123';
        $this->assertStringContainsString('texts still go elsewhere', $message());

        // When Twilio doesn't list the number's settings, the check doesn't guess.
        $numbersStatus = 503;
        $this->assertStringContainsString('didn\'t say where', $message());
        [$number, $numbersStatus] = [[], 200];
        $this->assertStringContainsString('isn\'t in this Twilio account', $message());
    }

    public function test_keys_are_saved_with_a_note_when_the_service_cannot_be_reached(): void
    {
        Http::fake(['api.twilio.com/*' => Http::failedConnection()]);
        $this->as($this->admin())->putJson('/api/v1/integrations/twilio', ['current_password' => 'password', 'account_sid' => self::SID, 'auth_token' => self::TOKEN, 'from' => '+18135550100'])
            ->assertOk()->assertJsonPath('data.status', 'connected')->assertJsonPath('check.ok', false)->assertJsonPath('check.refused', false);
    }

    public function test_google_sign_in_and_facebook_keys_are_checked(): void
    {
        $google = 'invalid_client';
        $facebook = Http::response(['error' => ['message' => 'Invalid appsecret_proof provided in the API argument']], 400);
        Http::fake([
            'oauth2.googleapis.com/*' => function () use (&$google) {
                return Http::response(['error' => $google], 400);
            },
            'graph.facebook.com/*' => function () use (&$facebook) {
                return $facebook;
            },
        ]);
        $admin = $this->admin();
        $keys = ['current_password' => 'password', 'client_id' => '5678-xyz.apps.googleusercontent.com', 'client_secret' => 'GOCSPX-abcdefghijklmnopqrstu'];
        $this->as($admin)->putJson('/api/v1/integrations/google_signin', $keys)->assertUnprocessable()->assertJsonValidationErrors('keys');
        $google = 'redirect_uri_mismatch';
        $refused = $this->as($admin)->putJson('/api/v1/integrations/google_signin', $keys)->assertUnprocessable();
        $this->assertStringContainsString('redirect address', $refused->json('errors.keys.0'));
        $this->assertSame(0, IntegrationCredential::query()->count());
        $google = 'invalid_grant';
        $this->as($admin)->putJson('/api/v1/integrations/google_signin', $keys)->assertOk()->assertJsonPath('check.ok', true);

        $keys = ['current_password' => 'password', 'app_secret' => str_repeat('a', 32), 'verify_token' => 'a-long-verify-token', 'page_access_token' => str_repeat('B', 60)];
        $refused = $this->as($admin)->putJson('/api/v1/integrations/facebook_leads', $keys)->assertUnprocessable();
        $this->assertStringContainsString('app secret', $refused->json('errors.keys.0'));
        $facebook = Http::response(['id' => '1', 'name' => 'Smart Choice']);
        $this->as($admin)->putJson('/api/v1/integrations/facebook_leads', $keys)->assertOk()->assertJsonPath('check.ok', true);
    }

    public function test_the_page_knows_whether_automatic_jobs_run_and_email_is_set_up(): void
    {
        config(['mail.default' => 'log']);
        $admin = $this->admin();
        $this->as($admin)->getJson('/api/v1/integrations')->assertOk()->assertJsonPath('meta', ['jobs_running' => false, 'email_ready' => false]);

        config(['mail.default' => 'smtp']);
        $this->artisan('schedule:test', ['--name' => 'crm-heartbeat'])->assertSuccessful();
        $this->as($admin)->getJson('/api/v1/integrations')->assertJsonPath('meta', ['jobs_running' => true, 'email_ready' => true]);
        // Bluehost runs the cron about every 15 minutes, so a 16-minute gap still counts as running.
        $this->travel(16)->minutes();
        $this->as($admin)->getJson('/api/v1/integrations')->assertJsonPath('meta.jobs_running', true);
        $this->travel(5)->minutes();
        $this->as($admin)->getJson('/api/v1/integrations')->assertJsonPath('meta.jobs_running', false);
    }
}
