<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\Project;
use App\Models\User;
use App\Notifications\AccountPasswordLink;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Tests\TestCase;

class AccountAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_remember_me_issues_a_longer_session_than_a_normal_sign_in(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);

        $normal = $this->postJson('/api/v1/auth/login', ['email' => $staff->email, 'password' => 'password', 'area' => 'staff'])
            ->assertOk()->assertJsonPath('expires_in', 480 * 60);
        $remembered = $this->postJson('/api/v1/auth/login', ['email' => $staff->email, 'password' => 'password', 'area' => 'staff', 'remember' => true])
            ->assertOk()->assertJsonPath('expires_in', 43200 * 60);

        $this->travel(9)->hours();
        $this->app['auth']->forgetGuards();
        $this->withToken($normal->json('token'))->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->app['auth']->forgetGuards();
        $this->withToken($remembered->json('token'))->getJson('/api/v1/auth/me')->assertOk();
    }

    public function test_forgot_password_only_emails_active_accounts_in_the_requested_workspace_and_never_reveals_which(): void
    {
        Notification::fake();
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $disabled = User::factory()->create(['role' => UserRole::Staff, 'disabled_at' => now()]);

        foreach ([[$staff->email, 'staff'], [$staff->email, 'customer'], [$disabled->email, 'staff'], ['nobody@example.test', 'staff']] as [$email, $area]) {
            $this->postJson('/api/v1/auth/forgot-password', ['email' => $email, 'area' => $area])
                ->assertStatus(202)->assertJsonPath('message', 'If that account exists, we sent a link to reset the password.');
        }

        Notification::assertSentToTimes($staff, AccountPasswordLink::class, 1);
        Notification::assertNotSentTo($disabled, AccountPasswordLink::class);
    }

    public function test_password_reset_changes_the_password_once_and_signs_out_every_session(): void
    {
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $customer->createToken('old-session');
        $token = Password::broker()->createToken($customer);
        $payload = ['token' => $token, 'email' => strtoupper($customer->email), 'password' => 'New-password-2026', 'password_confirmation' => 'New-password-2026'];

        $this->postJson('/api/v1/auth/reset-password', [...$payload, 'password' => 'short', 'password_confirmation' => 'short'])->assertUnprocessable();
        $this->postJson('/api/v1/auth/reset-password', $payload)->assertOk();
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $this->postJson('/api/v1/auth/reset-password', $payload)->assertUnprocessable()
            ->assertJsonPath('message', 'This reset link is invalid or has expired. Request a new one.');

        $this->postJson('/api/v1/auth/login', ['email' => $customer->email, 'password' => 'New-password-2026', 'area' => 'customer'])->assertOk();
    }

    public function test_profile_name_and_password_change_require_the_current_password_and_keep_only_this_session(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $staff->createToken('other-device');
        $current = $staff->createToken('this-device')->plainTextToken;

        $this->withToken($current)->patchJson('/api/v1/auth/profile', ['name' => '  Jordan Ellis '])->assertOk()->assertJsonPath('data.name', 'Jordan Ellis');
        $this->withToken($current)->putJson('/api/v1/auth/password', ['current_password' => 'wrong', 'password' => 'Another-pass-2026', 'password_confirmation' => 'Another-pass-2026'])
            ->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $this->withToken($current)->putJson('/api/v1/auth/password', ['current_password' => 'password', 'password' => 'Another-pass-2026', 'password_confirmation' => 'Another-pass-2026'])
            ->assertNoContent();

        $this->assertSame(['this-device'], $staff->tokens()->pluck('name')->all());
    }

    public function test_people_choose_english_or_spanish_for_their_screens(): void
    {
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $token = $contact->createToken('phone')->plainTextToken;

        $this->withToken($token)->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.locale', 'en');
        $this->withToken($token)->patchJson('/api/v1/auth/profile', ['name' => $contact->name, 'locale' => 'es'])->assertOk()->assertJsonPath('data.locale', 'es');
        $this->withToken($token)->patchJson('/api/v1/auth/profile', ['name' => $contact->name, 'locale' => 'fr'])->assertUnprocessable()->assertJsonValidationErrors('locale');
        // Leaving it out keeps the choice.
        $this->withToken($token)->patchJson('/api/v1/auth/profile', ['name' => 'New name'])->assertOk()->assertJsonPath('data.locale', 'es');
    }

    public function test_only_administrators_manage_staff_and_the_last_active_administrator_is_protected(): void
    {
        Notification::fake();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);

        $this->authenticate($staff);
        $this->getJson('/api/v1/staff-members')->assertForbidden();
        $this->postJson('/api/v1/staff-members', ['name' => 'X', 'email' => 'x@example.test', 'role' => 'admin'])->assertForbidden();

        $this->authenticate($admin);
        $invited = $this->postJson('/api/v1/staff-members', [
            'name' => 'Riley Park', 'email' => 'Riley@Example.test', 'role' => 'staff', 'permissions' => [Permissions::SALES_MANAGE, Permissions::SALES_MANAGE],
        ])->assertUnprocessable();
        $invited = $this->postJson('/api/v1/staff-members', [
            'name' => 'Riley Park', 'email' => 'Riley@Example.test', 'role' => 'staff', 'permissions' => [Permissions::SALES_MANAGE],
        ])->assertCreated()->assertJsonPath('data.email', 'riley@example.test')->assertJsonPath('data.permissions', [Permissions::SALES_MANAGE]);
        Notification::assertSentTo(User::find($invited->json('data.id')), AccountPasswordLink::class);

        $this->patchJson("/api/v1/staff-members/{$admin->id}", ['active' => false])->assertUnprocessable();
        $this->patchJson("/api/v1/staff-members/{$admin->id}", ['role' => 'staff'])->assertUnprocessable();
        $this->assertSame(UserRole::Admin, $admin->refresh()->role);

        $this->postJson('/api/v1/staff-members', ['name' => 'Every Grant', 'email' => 'every@example.test', 'role' => 'staff', 'permissions' => Permissions::keys()])
            ->assertCreated();
        $this->postJson('/api/v1/staff-members', ['name' => 'Bad grant', 'email' => 'bad@example.test', 'role' => 'staff', 'permissions' => ['settings.everything']])
            ->assertUnprocessable()->assertJsonValidationErrors('permissions.0');
    }

    public function test_an_imported_staff_member_without_an_email_gets_one_added_once_before_a_password_link(): void
    {
        Notification::fake();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $taken = User::factory()->create(['role' => UserRole::Staff, 'email' => 'taken@example.test']);
        $imported = User::factory()->create(['role' => UserRole::Staff, 'email' => null, 'disabled_at' => now()]);

        $this->authenticate($admin);
        $this->postJson("/api/v1/staff-members/{$imported->id}/invite")->assertNotFound();
        $this->patchJson("/api/v1/staff-members/{$imported->id}", ['active' => true])->assertOk()->assertJsonPath('data.email', null);
        $this->postJson("/api/v1/staff-members/{$imported->id}/invite")->assertUnprocessable()->assertJsonValidationErrors('email');
        Notification::assertNothingSent();

        $this->patchJson("/api/v1/staff-members/{$imported->id}", ['email' => 'taken@example.test'])->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->patchJson("/api/v1/staff-members/{$imported->id}", ['email' => 'Nell@Example.test'])->assertOk()->assertJsonPath('data.email', 'nell@example.test');
        $this->patchJson("/api/v1/staff-members/{$imported->id}", ['email' => 'other@example.test'])->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->patchJson("/api/v1/staff-members/{$taken->id}", ['email' => 'changed@example.test'])->assertUnprocessable();
        $this->assertSame('taken@example.test', $taken->refresh()->email);

        $this->postJson("/api/v1/staff-members/{$imported->id}/invite")->assertAccepted();
        Notification::assertSentTo($imported->refresh(), AccountPasswordLink::class);
    }

    public function test_deactivated_staff_lose_their_sessions_and_cannot_sign_in_or_be_assigned(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $staffToken = $staff->createToken('device')->plainTextToken;

        $this->authenticate($admin);
        $this->patchJson("/api/v1/staff-members/{$staff->id}", ['active' => false])->assertOk()->assertJsonPath('data.active', false);
        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_id' => $staff->id]);

        $this->getJson('/api/v1/staff')->assertOk()->assertJsonMissing(['id' => $staff->id]);
        $this->postJson('/api/v1/leads', ['name' => 'Porch Repair', 'status' => 'new', 'source' => 'phone', 'assignee_ids' => [$staff->id]])
            ->assertUnprocessable();

        $this->app['auth']->forgetGuards();
        $this->withToken($staffToken)->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->postJson('/api/v1/auth/login', ['email' => $staff->email, 'password' => 'password', 'area' => 'staff'])->assertUnauthorized();
    }

    public function test_feature_grants_open_exactly_the_granted_areas(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $leads = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::LEADS_VIEW_ALL]]);
        $projects = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]);
        $account = CustomerAccount::factory()->create();
        Lead::factory()->create(['created_by' => $admin->id]);
        Project::factory()->create(['customer_account_id' => $account->id]);

        $this->authenticate($sales);
        $this->getJson('/api/v1/sales/documents')->assertOk();
        $this->getJson('/api/v1/customers')->assertOk();
        $this->postJson('/api/v1/customers', ['name' => 'Not allowed'])->assertForbidden();
        $this->getJson('/api/v1/leads')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/trash')->assertForbidden();
        // Managing sales includes seeing it, so the session lists both.
        $this->getJson('/api/v1/auth/me')->assertJsonPath('data.permissions', [Permissions::SALES_VIEW, Permissions::SALES_MANAGE]);

        $this->authenticate($leads);
        $this->getJson('/api/v1/leads')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/sales/documents')->assertForbidden();

        $this->authenticate($projects);
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data');

        $this->authenticate($admin);
        $this->getJson('/api/v1/auth/me')->assertJsonPath('data.permissions', Permissions::keys());
    }

    public function test_support_grant_shows_every_ticket_while_other_staff_see_only_their_own(): void
    {
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $this->authenticate($contact);
        $ticket = $this->postJson('/api/v1/support/tickets', ['subject' => 'Gutter leak', 'message' => 'Water is coming in.'])->assertCreated()->json('data.id');

        $this->authenticate(User::factory()->create(['role' => UserRole::Staff]));
        $this->getJson('/api/v1/support/tickets')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/support/tickets/{$ticket}")->assertNotFound();

        $this->authenticate(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SUPPORT_MANAGE]]));
        $this->getJson('/api/v1/support/tickets')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/support/tickets/{$ticket}")->assertOk();
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    public function test_unauthenticated_requests_without_json_headers_get_401(): void
    {
        $this->get('/api/v1/auth/me')->assertUnauthorized();
    }
}
