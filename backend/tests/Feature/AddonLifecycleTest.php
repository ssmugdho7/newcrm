<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\HostingConnection;
use App\Models\ModuleInstallation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class AddonLifecycleTest extends TestCase
{
    use RefreshDatabase;

    public function test_installation_controls_staff_navigation_and_retains_configuration_after_uninstall(): void
    {
        $this->authenticate(UserRole::Admin);
        $this->getJson('/api/v1/addons')
            ->assertOk()
            ->assertJsonPath('data.0.installed', false)
            ->assertJsonCount(6, 'data.0.fields');
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertExactJson(['data' => [], 'open' => []]);
        $this->getJson('/api/v1/addons/quick-resources')->assertNotFound();

        $settings = [
            'title' => 'Staff links',
            'description' => 'Daily resources',
            'link_label' => 'Field handbook',
            'link_url' => 'https://example.test/handbook',
        ];

        $this->putJson('/api/v1/addons/quick-resources/settings', ['settings' => $settings])->assertConflict();
        $this->postJson('/api/v1/addons/unknown/install')->assertNotFound();
        $this->postJson('/api/v1/addons/quick-resources/install')->assertOk()->assertJsonPath('data.installed', true);
        $this->postJson('/api/v1/addons/quick-resources/install')->assertOk()->assertJsonPath('data.installed', true);
        $this->assertSame(1, ModuleInstallation::whereNotNull('installed_at')->count());
        $this->putJson('/api/v1/addons/quick-resources/settings', ['settings' => $settings])
            ->assertOk()->assertJsonPath('data.settings.title', 'Staff links');
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertJsonPath('data.0.href', '/admin/resources');

        foreach (['delete', 'DELETE ', ' DELETE', ''] as $wrong) {
            $this->deleteJson('/api/v1/addons/quick-resources', ['confirmation' => $wrong])
                ->assertUnprocessable()
                ->assertJsonValidationErrors('confirmation');
        }
        $this->getJson('/api/v1/addons/quick-resources')->assertOk()->assertJsonPath('data.link_url', $settings['link_url']);

        $this->deleteJson('/api/v1/addons/quick-resources', ['confirmation' => 'DELETE'])->assertOk()->assertJsonPath('data.installed', false);
        $this->deleteJson('/api/v1/addons/quick-resources', ['confirmation' => 'DELETE'])->assertOk()->assertJsonPath('data.installed', false);
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertExactJson(['data' => [], 'open' => []]);
        $this->getJson('/api/v1/addons/quick-resources')->assertNotFound();
        $this->postJson('/api/v1/addons/quick-resources/install')->assertOk()->assertJsonPath('data.settings.link_label', 'Field handbook');
        $this->getJson('/api/v1/addons/quick-resources')->assertOk()->assertJsonPath('data.link_url', $settings['link_url']);
    }

    public function test_settings_validate_manifest_and_notice_has_an_independent_lifecycle(): void
    {
        $this->authenticate(UserRole::Admin);
        $this->postJson('/api/v1/addons/quick-resources/install')->assertOk();
        $this->postJson('/api/v1/addons/workspace-notice/install')->assertOk();
        $this->getJson('/api/v1/addons/workspace-notice')->assertOk()->assertExactJson(['data' => null]);

        $this->putJson('/api/v1/addons/quick-resources/settings', ['settings' => [
            'title' => 'Staff links',
            'link_label' => 'Field handbook',
            'link_url' => 'javascript:alert(1)',
            'secondary_url' => 'https://example.test/forms',
        ]])->assertUnprocessable()->assertJsonValidationErrors(['settings.link_url', 'settings.secondary_label']);

        $notice = ['title' => 'Schedule update', 'message' => 'The office opens at 9.', 'tone' => 'warning'];
        $this->putJson('/api/v1/addons/workspace-notice/settings', ['settings' => $notice + ['raw_html' => '<b>text</b>']])
            ->assertUnprocessable()->assertJsonValidationErrors('settings');
        $this->putJson('/api/v1/addons/workspace-notice/settings', ['settings' => [...$notice, 'tone' => 'other']])
            ->assertUnprocessable()->assertJsonValidationErrors('settings.tone');
        $this->putJson('/api/v1/addons/workspace-notice/settings', ['settings' => $notice])->assertOk();

        $this->deleteJson('/api/v1/addons/quick-resources', ['confirmation' => 'DELETE'])->assertOk();
        $this->authenticate(UserRole::Staff);
        $this->getJson('/api/v1/addons/workspace-notice')->assertOk()->assertExactJson(['data' => $notice]);
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertExactJson(['data' => [], 'open' => []]);
    }

    public function test_only_admins_manage_addons_and_customers_cannot_access_module_content(): void
    {
        $this->getJson('/api/v1/addons/navigation')->assertUnauthorized();

        $this->authenticate(UserRole::Admin);
        $this->postJson('/api/v1/addons/quick-resources/install')->assertOk();
        $this->authenticate(UserRole::Staff);
        $this->getJson('/api/v1/addons/quick-resources')->assertOk();
        $this->getJson('/api/v1/addons')->assertForbidden();
        $this->postJson('/api/v1/addons/workspace-notice/install')->assertForbidden();
        $this->putJson('/api/v1/addons/quick-resources/settings', ['settings' => []])->assertForbidden();
        $this->deleteJson('/api/v1/addons/quick-resources', ['confirmation' => 'DELETE'])->assertForbidden();

        $this->authenticate(UserRole::Customer);
        $this->getJson('/api/v1/addons/navigation')->assertForbidden();
        $this->getJson('/api/v1/addons/quick-resources')->assertForbidden();
        $this->getJson('/api/v1/addons/workspace-notice')->assertForbidden();
    }

    public function test_hosting_install_verifies_credentials_before_activating_and_blocks_removing_a_dependency_in_use(): void
    {
        $origin = 'https://cpanel.example.test:2083';
        $token = 'testTokenThatMustStayPrivate';
        config(['hosting.cpanel_origin' => $origin]);
        Http::preventStrayRequests();
        Http::fake([
            $origin.'/execute/DomainInfo/list_domains*' => Http::sequence()
                ->push(['result' => ['status' => 0, 'errors' => [$token]]])
                ->push(['result' => ['status' => 1, 'data' => ['main_domain' => 'example.test']]])
                ->push(['result' => ['status' => 1, 'data' => ['main_domain' => 'example.test']]])
                ->push(['result' => ['status' => 1, 'data' => ['main_domain' => 'example.test']]]),
        ]);
        $this->authenticate(UserRole::Admin);
        $api = '/api/v1/addons/bluehost-mail';
        $dependency = '/api/v1/addons/bluehost-connection';
        $credentials = ['username' => 'testaccount', 'token' => $token];
        $this->getJson('/api/v1/hosting/connection')->assertNotFound();
        $this->postJson($dependency.'/install')->assertConflict();
        $this->postJson($api.'/install')->assertUnprocessable()->assertJsonValidationErrors(['username', 'token']);
        $failed = $this->postJson($api.'/install', $credentials)->assertStatus(502);
        $this->assertStringNotContainsString($token, $failed->getContent());
        $this->assertDatabaseEmpty('hosting_connections');
        $this->assertSame(0, ModuleInstallation::whereNotNull('installed_at')->count());

        $installed = $this->postJson($api.'/install', $credentials)
            ->assertOk()->assertJsonPath('data.installed', true)
            ->assertJsonPath('data.requires.0.key', 'bluehost-connection')
            ->assertJsonPath('data.requires.0.installed', true)
            ->assertJsonPath('data.provider.configured', true);
        $this->assertStringNotContainsString($token, $installed->getContent());
        $this->assertNotSame($token, DB::table('hosting_connections')->value('token'));
        $this->assertSame($token, HostingConnection::firstOrFail()->token);
        $this->postJson($api.'/test-connection')->assertOk()->assertJsonPath('data.connected', true);
        $catalogue = $this->getJson('/api/v1/addons')->assertOk();
        $this->assertStringNotContainsString($token, $catalogue->getContent());
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertJsonPath('data.0.href', '/admin/hosting');

        $this->deleteJson($dependency, ['confirmation' => 'DELETE'])->assertUnprocessable()
            ->assertJsonValidationErrors('dependency');
        $this->getJson('/api/v1/hosting/connection')->assertOk()->assertJsonPath('data.connected', true);
        $this->deleteJson($api, ['confirmation' => 'DELETE'])->assertOk()->assertJsonPath('data.installed', false);
        $this->getJson('/api/v1/hosting/mailboxes')->assertNotFound();
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertExactJson(['data' => [], 'open' => []]);
        $this->deleteJson($dependency, ['confirmation' => 'DELETE'])->assertOk()->assertJsonPath('data.installed', false);
        $this->postJson($api.'/install')->assertOk()->assertJsonPath('data.requires.0.installed', true);
        $this->authenticate(UserRole::Staff);
        $this->getJson('/api/v1/addons/navigation')->assertOk()->assertExactJson(['data' => [], 'open' => []]);
        $this->getJson('/api/v1/hosting/connection')->assertForbidden();
    }

    private function authenticate(UserRole $role): void
    {
        $user = User::factory()->create(['role' => $role]);
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('addon-test')->plainTextToken);
    }
}
