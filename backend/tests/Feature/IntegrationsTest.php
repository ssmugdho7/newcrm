<?php

namespace Tests\Feature;

use App\Enums\UserRole;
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
        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['phone.use', 'solar.manage']]);
        $this->as($staff)->getJson('/api/v1/integrations')->assertForbidden();
        $this->as($staff)->putJson('/api/v1/integrations/twilio', ['account_sid' => self::SID])->assertForbidden();

        $admin = $this->admin();
        $list = $this->as($admin)->getJson('/api/v1/integrations')->assertOk();
        $this->assertSame(['twilio', 'telegram', 'google_solar', 'square', 'google_signin', 'facebook_leads'], array_column($list->json('data'), 'key'));
        $this->assertSame('off', $list->json('data.0.status'));
        $this->assertNotEmpty($list->json('data.0.benefits'));
        $this->assertStringEndsWith('/auth/google/callback', $list->json('data.4.extra.redirect_uri'));
        $this->as($admin)->getJson('/api/v1/integrations/nope')->assertStatus(405);
        $this->as($admin)->putJson('/api/v1/integrations/nope', [])->assertNotFound();

        $this->as($admin)->putJson('/api/v1/integrations/twilio', ['account_sid' => 'nope', 'auth_token' => self::TOKEN, 'from' => '813 555 0100'])
            ->assertUnprocessable()->assertJsonValidationErrors('account_sid');
        $this->as($admin)->putJson('/api/v1/integrations/twilio', ['account_sid' => self::SID])
            ->assertUnprocessable()->assertJsonValidationErrors(['auth_token', 'from']);
        $this->assertFalse(Twilio::enabled());

        $saved = $this->as($admin)->putJson('/api/v1/integrations/twilio', ['account_sid' => self::SID, 'auth_token' => self::TOKEN, 'from' => '(813) 555-0100'])->assertOk();
        $this->assertSame('connected', $saved->json('data.status'));
        $this->assertStringNotContainsString(self::TOKEN, $saved->getContent());
        $this->assertSame([true, 'crm', null], [$saved->json('data.fields.1.set'), $saved->json('data.fields.1.source'), $saved->json('data.fields.1.value')]);
        $this->assertSame('+18135550100', $saved->json('data.fields.2.value'));
        $this->assertSame($admin->name, $saved->json('data.updated_by'));
        $this->assertTrue(Twilio::enabled());
        $this->assertStringNotContainsString(self::TOKEN, (string) DB::table('integration_credentials')->value('values'));

        // A blank secret keeps the saved one; the plain values can change.
        $this->as($admin)->putJson('/api/v1/integrations/twilio', ['account_sid' => self::SID, 'auth_token' => '', 'from' => '+1 727 555 0199'])->assertOk();
        $this->assertSame(self::TOKEN, config('services.twilio.auth_token'));
        $this->assertSame('+17275550199', config('services.twilio.from'));
        $this->assertStringNotContainsString(self::TOKEN, $this->as($admin)->getJson('/api/v1/integrations')->getContent());
    }

    public function test_keys_are_checked_with_the_service_and_removing_them_falls_back_to_the_server_file(): void
    {
        config(['services.telegram.bot_token' => '']);
        Integrations::apply(booting: true);
        $admin = $this->admin();
        $this->as($admin)->postJson('/api/v1/integrations/telegram/test')->assertOk()->assertJsonPath('data.ok', false);

        $accepted = true;
        Http::fake(function () use (&$accepted) {
            return $accepted ? Http::response(['ok' => true, 'result' => ['username' => 'SmartChoiceBot']]) : Http::response(['ok' => false], 401);
        });
        $this->as($admin)->putJson('/api/v1/integrations/telegram', ['bot_token' => '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw1'])->assertOk()->assertJsonPath('data.status', 'connected');
        $this->assertTrue(TelegramAlerts::configured());
        $this->as($admin)->postJson('/api/v1/integrations/telegram/test')->assertOk()
            ->assertJsonPath('data.ok', true)->assertJsonPath('data.message', 'Connected to the bot @SmartChoiceBot.');

        $accepted = false;
        $this->as($admin)->postJson('/api/v1/integrations/telegram/test')->assertOk()->assertJsonPath('data.ok', false);

        $this->as($admin)->deleteJson('/api/v1/integrations/telegram', ['confirmation' => 'delete'])->assertUnprocessable();
        $this->as($admin)->deleteJson('/api/v1/integrations/telegram', ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertFalse(TelegramAlerts::configured());
        $this->assertSame(0, IntegrationCredential::query()->count());

        // A key in the server file shows as set there; saving others doesn't need it retyped.
        config(['services.google.client_id' => '1234-abc.apps.googleusercontent.com']);
        Integrations::apply(booting: true);
        $this->getJson('/api/v1/public/google-sign-in')->assertOk()->assertJsonPath('data.client_id', null);
        $list = $this->as($admin)->getJson('/api/v1/integrations')->json('data.4');
        $this->assertSame(['incomplete', 'server'], [$list['status'], $list['fields'][0]['source']]);
        $this->as($admin)->putJson('/api/v1/integrations/google_signin', ['client_secret' => 'GOCSPX-abcdefghijklmnopqrstu'])
            ->assertOk()->assertJsonPath('data.status', 'connected');
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/public/google-sign-in')->assertOk()->assertJsonPath('data.client_id', '1234-abc.apps.googleusercontent.com');
    }
}
