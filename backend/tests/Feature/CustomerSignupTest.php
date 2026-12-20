<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\User;
use App\Notifications\CustomerWelcomeMail;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerSignupTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, string> */
    private function form(array $changes = []): array
    {
        return $changes + [
            'name' => 'Jordan Lee', 'company' => '', 'email' => 'Jordan@Example.test', 'phone' => '(813) 555-0142',
            'address' => '42  Palm Ave', 'city' => 'Tampa', 'state' => 'FL', 'zip' => '33602', 'locale' => 'es',
            'password' => 'A long portal password 1', 'password_confirmation' => 'A long portal password 1', 'company_website' => '',
        ];
    }

    public function test_customers_create_their_own_account_once_an_admin_turns_sign_up_on(): void
    {
        Notification::fake();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);

        // Off until the add-on is installed.
        $this->getJson('/api/v1/public/customer-signup')->assertOk()->assertJsonPath('data.enabled', false);
        $this->postJson('/api/v1/auth/register', $this->form())->assertNotFound();

        Sanctum::actingAs($staff);
        $this->postJson('/api/v1/addons/customer-signup/install')->assertForbidden();
        Sanctum::actingAs($admin);
        $this->postJson('/api/v1/addons/customer-signup/install')->assertOk()->assertJsonPath('data.installed', true);
        $this->putJson('/api/v1/addons/customer-signup/settings', ['settings' => ['intro' => 'Already a customer? Ask us for your sign-in instead.']])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/public/customer-signup')->assertOk()
            ->assertJsonPath('data.enabled', true)->assertJsonPath('data.intro', 'Already a customer? Ask us for your sign-in instead.');

        $this->postJson('/api/v1/auth/register', $this->form(['phone' => 'none', 'zip' => '', 'password_confirmation' => 'something else']))
            ->assertUnprocessable()->assertJsonValidationErrors(['phone', 'zip', 'password']);
        $this->postJson('/api/v1/auth/register', $this->form(['email' => $staff->email]))
            ->assertUnprocessable()->assertJsonValidationErrors(['email' => 'An account already uses this email.']);
        // The hidden spam trap: nothing is created.
        $this->postJson('/api/v1/auth/register', $this->form(['company_website' => 'http://spam.test']))->assertUnprocessable();
        $this->assertSame(0, CustomerAccount::query()->count());

        $session = $this->postJson('/api/v1/auth/register', $this->form())->assertCreated();
        $this->assertNotEmpty($session->json('token'));
        $this->assertSame('customer', $session->json('user.role'));

        $contact = User::query()->where('email', 'jordan@example.test')->sole();
        $account = CustomerAccount::query()->findOrFail($contact->customer_account_id);
        $this->assertSame(['Jordan Lee', '(813) 555-0142', "42 Palm Ave\nTampa, FL 33602", "42 Palm Ave\nTampa, FL 33602"],
            [$account->name, $account->phone, $account->billing_address, $account->service_address]);
        $this->assertSame(['es', '(813) 555-0142'], [$contact->locale, $contact->contact_phone]);
        $this->assertEqualsCanonicalizing(PortalPermissions::keys(), $contact->portal_permissions);
        $this->assertNull($contact->portal_access_disabled_at);
        Notification::assertSentTo($contact, CustomerWelcomeMail::class);
        $this->assertSame([$admin->id], CrmNotification::query()->where('kind', 'customer')->pluck('user_id')->all());
        $this->assertSame('New customer sign-up: Jordan Lee', CrmNotification::query()->where('kind', 'customer')->value('title'));
        $this->assertDatabaseHas('record_activities', ['record_type' => 'customer', 'record_id' => $account->id, 'action' => 'registered']);

        // The new token opens the portal for their own account.
        $this->app['auth']->forgetGuards();
        $this->withToken($session->json('token'))->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.email', 'jordan@example.test');

        // A company name becomes the account name. (Another visitor: each address gets 5 tries a minute.)
        $this->app['auth']->forgetGuards();
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.9'])->postJson('/api/v1/auth/register', $this->form(['email' => 'sam@example.test', 'name' => 'Sam Ortiz', 'company' => 'Ortiz Rentals LLC']))->assertCreated();
        $this->assertSame('Ortiz Rentals LLC', CustomerAccount::query()->findOrFail(User::query()->where('email', 'sam@example.test')->sole()->customer_account_id)->name);

        // Uninstalled again: the page and the endpoint close.
        Sanctum::actingAs($admin);
        $this->deleteJson('/api/v1/addons/customer-signup', ['confirmation' => 'DELETE'])->assertSuccessful();
        $this->app['auth']->forgetGuards();
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.10'])->postJson('/api/v1/auth/register', $this->form(['email' => 'late@example.test']))->assertNotFound();
    }

    public function test_one_visitor_gets_five_tries_a_minute(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->postJson('/api/v1/addons/customer-signup/install')->assertOk();
        $this->app['auth']->forgetGuards();
        for ($try = 0; $try < 5; $try++) {
            $this->postJson('/api/v1/auth/register', $this->form(['zip' => '']))->assertUnprocessable();
        }
        $this->postJson('/api/v1/auth/register', $this->form())->assertTooManyRequests();
    }
}
