<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\HostingConnection;
use App\Models\User;
use App\Modules\AddonInstallations;
use App\Modules\AddonRegistry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class HostingManagementTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = 'https://cpanel.example.test:2083';

    private const PREFIX = self::ORIGIN.'/execute/';

    private const TOKEN = 'exampleTokenForTesting';

    protected function setUp(): void
    {
        parent::setUp();

        config(['hosting.cpanel_origin' => self::ORIGIN]);
        Http::preventStrayRequests();
        $this->app->make(AddonInstallations::class)->install(AddonRegistry::HOSTING);
    }

    public function test_only_administrators_can_access_hosting(): void
    {
        $this->getJson('/api/v1/hosting/connection')->assertUnauthorized();

        foreach ([UserRole::Staff, UserRole::Customer] as $role) {
            $this->loginAs($role);
            $this->getJson('/api/v1/hosting/connection')->assertForbidden();
            $this->postJson('/api/v1/hosting/mailboxes', [])->assertForbidden();
            $this->putJson('/api/v1/hosting/connection', [])->assertForbidden();
            $this->deleteJson('/api/v1/hosting/connection', ['confirmation' => 'DELETE'])->assertForbidden();
        }

        Http::assertNothingSent();
    }

    public function test_connection_is_verified_against_pinned_host_and_token_is_encrypted_and_redacted(): void
    {
        $this->loginAs(UserRole::Admin);
        Http::fake([
            self::PREFIX.'DomainInfo/list_domains*' => $this->cpanel([
                'main_domain' => 'company.test',
                'addon_domains' => ['other.test'],
                'sub_domains' => ['office.company.test'],
                'parked_domains' => [],
            ]),
        ]);

        $this->getJson('/api/v1/hosting/connection')->assertOk()->assertJsonPath('data.connected', false);
        $this->putJson('/api/v1/hosting/connection', [
            'username' => 'acct',
            'token' => self::TOKEN,
            'origin' => 'https://unapproved.example.test',
        ])->assertOk()
            ->assertJsonPath('data.origin', self::ORIGIN)
            ->assertJsonPath('data.connected', true)
            ->assertJsonMissingPath('data.token');

        $this->assertNotEquals(self::TOKEN, DB::table('hosting_connections')->value('token'));
        $this->assertSame(self::TOKEN, HostingConnection::firstOrFail()->token);
        $this->assertArrayNotHasKey('token', HostingConnection::firstOrFail()->toArray());

        $this->getJson('/api/v1/hosting/domains')->assertOk()->assertJsonPath('data.0.name', 'company.test')
            ->assertJsonPath('data.1.type', 'Addon')->assertJsonCount(3, 'data');
        Http::assertSent(fn (Request $request) => str_starts_with($request->url(), self::PREFIX.'DomainInfo/list_domains')
            && $request->hasHeader('Authorization', 'cpanel acct:'.self::TOKEN));

        config(['hosting.cpanel_origin' => 'https://newhost.example.test:2083']);
        $this->getJson('/api/v1/hosting/connection')->assertOk()->assertJsonPath('data.connected', false);
        $this->getJson('/api/v1/hosting/domains')->assertConflict();
        Http::assertSentCount(2);

        $this->deleteJson('/api/v1/hosting/connection', ['confirmation' => 'delete'])->assertUnprocessable();
        $this->deleteJson('/api/v1/hosting/connection', ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseEmpty('hosting_connections');
    }

    public function test_mailbox_creation_and_password_change_send_passwords_only_in_form_body(): void
    {
        $this->loginAs(UserRole::Admin);
        $this->connect();
        Http::fake([
            self::PREFIX.'Email/list_pops_with_disk*' => $this->cpanel([
                ['email' => 'office@company.test', 'humandiskused' => '1 MB', 'txtdiskquota' => 250, 'humandiskquota' => '250 MB'],
                ['email' => 'Main Account', 'login' => 'acct'],
            ]),
            self::PREFIX.'Email/add_pop' => $this->cpanel(),
            self::PREFIX.'Email/passwd_pop' => $this->cpanel(),
            self::PREFIX.'Email/edit_pop_quota*' => $this->cpanel(),
        ]);

        $this->getJson('/api/v1/hosting/mailboxes')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.address', 'office@company.test')
            ->assertJsonPath('data.0.quota_mb', 250);

        $this->postJson('/api/v1/hosting/mailboxes', [
            'address' => 'office@company.test', 'password' => 'test-password-plus!', 'quota_mb' => 250,
        ])->assertNoContent();
        $this->patchJson('/api/v1/hosting/mailboxes/password', [
            'address' => 'office@company.test', 'password' => 'test-new-password!',
        ])->assertNoContent();
        $this->patchJson('/api/v1/hosting/mailboxes/quota', [
            'address' => 'office@company.test', 'quota_mb' => 500,
        ])->assertNoContent();

        Http::assertSent(fn (Request $request) => $request->url() === self::PREFIX.'Email/add_pop'
            && $request->method() === 'POST'
            && $request['email'] === 'office' && $request['domain'] === 'company.test'
            && $request['password'] === 'test-password-plus!' && (int) $request['quota'] === 250);
        Http::assertSent(fn (Request $request) => $request->url() === self::PREFIX.'Email/passwd_pop'
            && $request->method() === 'POST' && $request['password'] === 'test-new-password!');
        Http::assertSent(fn (Request $request) => str_starts_with($request->url(), self::PREFIX.'Email/edit_pop_quota?')
            && (int) $request['quota'] === 500);
    }

    public function test_deletes_require_exact_confirmation_and_forwarding_uses_cpanel_parameters(): void
    {
        $this->loginAs(UserRole::Admin);
        $this->connect();
        Http::fake([
            self::PREFIX.'Email/delete_pop*' => $this->cpanel(),
            self::PREFIX.'Email/list_forwarders*' => $this->cpanel([
                ['dest' => 'sales@company.test', 'forward' => 'team@example.test'],
                ['dest' => 'workorders@company.test', 'forward' => '| script'],
            ]),
            self::PREFIX.'Email/add_forwarder*' => $this->cpanel(),
            self::PREFIX.'Email/delete_forwarder*' => $this->cpanel(),
        ]);
        $mail = ['address' => 'sales@company.test'];
        $forward = $mail + ['destination' => 'team@example.test'];

        foreach (['delete', ' DELETE ', 'Delete', null] as $confirmation) {
            $this->deleteJson('/api/v1/hosting/mailboxes', $mail + ['confirmation' => $confirmation])
                ->assertUnprocessable()->assertJsonValidationErrors('confirmation');
            $this->deleteJson('/api/v1/hosting/forwarders', $forward + ['confirmation' => $confirmation])
                ->assertUnprocessable()->assertJsonValidationErrors('confirmation');
        }
        Http::assertNothingSent();

        $this->getJson('/api/v1/hosting/forwarders?domain=company.test')->assertOk()
            ->assertJsonPath('data.0.destination', $forward['destination'])
            ->assertJsonPath('data.1.editable', false);
        $this->postJson('/api/v1/hosting/forwarders', $forward)->assertNoContent();
        $this->deleteJson('/api/v1/hosting/forwarders', $forward + ['confirmation' => 'DELETE'])->assertNoContent();
        $this->deleteJson('/api/v1/hosting/mailboxes', $mail + ['confirmation' => 'DELETE'])->assertNoContent();

        Http::assertSent(fn (Request $request) => str_starts_with($request->url(), self::PREFIX.'Email/add_forwarder?')
            && $request['email'] === $mail['address'] && $request['fwdemail'] === $forward['destination']
            && $request['domain'] === 'company.test' && $request['fwdopt'] === 'fwd');
        Http::assertSent(fn (Request $request) => str_starts_with($request->url(), self::PREFIX.'Email/delete_forwarder?')
            && $request['address'] === $mail['address'] && $request['forwarder'] === $forward['destination']);
        Http::assertSent(fn (Request $request) => str_starts_with($request->url(), self::PREFIX.'Email/delete_pop?')
            && $request['email'] === 'sales' && $request['domain'] === 'company.test');
    }

    public function test_provider_errors_do_not_replace_existing_token_or_disclose_sensitive_data(): void
    {
        $this->loginAs(UserRole::Admin);
        $this->connect();
        Http::fake([
            self::PREFIX.'DomainInfo/list_domains*' => Http::response([
                'result' => ['status' => 0, 'errors' => ['Failed newTokenSecret.']],
            ]),
            self::PREFIX.'Email/add_pop' => Http::response([
                'result' => ['status' => 0, 'errors' => ['Password test-password-plus! is invalid.']],
            ]),
        ]);

        $response = $this->putJson('/api/v1/hosting/connection', ['username' => 'wrong', 'token' => 'newTokenSecret'])
            ->assertStatus(502);
        $this->assertStringNotContainsString('newTokenSecret', $response->getContent());
        $this->assertSame('acct', HostingConnection::firstOrFail()->username);
        $this->assertSame(self::TOKEN, HostingConnection::firstOrFail()->token);

        $response = $this->postJson('/api/v1/hosting/mailboxes', [
            'address' => 'office@company.test', 'password' => 'test-password-plus!', 'quota_mb' => 250,
        ])->assertStatus(502);
        $this->assertStringNotContainsString('test-password-plus!', $response->getContent());
        Http::assertSentCount(2);
    }

    private function loginAs(UserRole $role): void
    {
        $this->app['auth']->forgetGuards();
        $this->actingAs(User::factory()->create(['role' => $role]), 'sanctum');
    }

    private function connect(): void
    {
        HostingConnection::create([
            'id' => HostingConnection::CPANEL,
            'origin' => self::ORIGIN,
            'username' => 'acct',
            'token' => self::TOKEN,
        ]);
    }

    private function cpanel(mixed $data = null)
    {
        return Http::response(['result' => ['status' => 1, 'data' => $data]]);
    }
}
