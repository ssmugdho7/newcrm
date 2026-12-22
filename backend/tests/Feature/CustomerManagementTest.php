<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CustomerManagementTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_manage_a_customer_account_and_only_its_contacts(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $account = $this->postJson('/api/v1/customers', [
            'name' => 'Harbor Household',
            'phone' => '555-0142',
            'billing_address' => '42 Billing Lane',
        ])->assertCreated()->assertJsonPath('data.billing_address', '42 Billing Lane')->json('data.id');
        $otherAccount = CustomerAccount::factory()->create();
        $this->patchJson("/api/v1/customers/{$account}", [
            'name' => 'Harbor Renovations', 'service_address' => '12 Sample Way',
        ])->assertOk()->assertJsonPath('data.service_address', '12 Sample Way');

        $contact = $this->postJson("/api/v1/customers/{$account}/contacts", [
            'name' => 'Avery Contact',
            'email' => 'AVERY@example.test',
            'password' => 'Demo Password Only!',
            'portal_enabled' => true,
        ])->assertCreated()->assertJsonPath('data.email', 'avery@example.test')
            ->assertJsonMissingPath('data.password')->json('data.id');
        $record = User::findOrFail($contact);
        $this->assertTrue(Hash::check('Demo Password Only!', $record->password));
        $this->assertSame(UserRole::Customer, $record->role);
        $this->assertSame($account, $record->customer_account_id);

        $this->getJson('/api/v1/customers?q=Harbor')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.contacts_count', 1);
        // The person's name or email finds the customer too.
        foreach (['Avery', 'avery@example'] as $term) {
            $this->getJson('/api/v1/customers?q='.$term)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $account);
        }
        $this->getJson("/api/v1/customers/{$account}/contacts")
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $contact);
        $this->getJson("/api/v1/customers/{$otherAccount->id}/contacts/{$contact}")->assertNotFound();
        $this->patchJson("/api/v1/customers/{$otherAccount->id}/contacts/{$contact}", [])->assertNotFound();
        $this->postJson("/api/v1/customers/{$otherAccount->id}/contacts", [
            'name' => 'Duplicate', 'email' => 'AVERY@example.test', 'portal_enabled' => false, 'password' => 'Demo Password Only!',
        ])->assertUnprocessable()->assertJsonValidationErrors('email');
    }

    public function test_staff_choose_a_contacts_portal_language(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $account = CustomerAccount::factory()->create();
        $contact = $this->postJson("/api/v1/customers/{$account->id}/contacts", [
            'name' => 'Rosa Contact', 'email' => 'rosa@example.test', 'password' => 'Demo Password Only!', 'portal_enabled' => true, 'locale' => 'es',
        ])->assertCreated()->assertJsonPath('data.locale', 'es')->json('data.id');
        $this->assertSame('es', User::findOrFail($contact)->locale);

        $this->patchJson("/api/v1/customers/{$account->id}/contacts/{$contact}", [
            'name' => 'Rosa Contact', 'email' => 'rosa@example.test', 'portal_enabled' => true, 'locale' => 'fr',
        ])->assertUnprocessable()->assertJsonValidationErrors('locale');
        // Leaving it out keeps the language the contact has.
        $this->patchJson("/api/v1/customers/{$account->id}/contacts/{$contact}", [
            'name' => 'Rosa Contact', 'email' => 'rosa@example.test', 'portal_enabled' => true,
        ])->assertOk()->assertJsonPath('data.locale', 'es');
        $this->patchJson("/api/v1/customers/{$account->id}/contacts/{$contact}", [
            'name' => 'Rosa Contact', 'email' => 'rosa@example.test', 'portal_enabled' => true, 'locale' => 'en',
        ])->assertOk()->assertJsonPath('data.locale', 'en');
    }

    public function test_conversion_creates_one_account_and_rolls_back_on_duplicate_email(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        User::factory()->create(['email' => 'already@example.test', 'role' => UserRole::Staff]);
        $lead = Lead::factory()->create(['created_by' => $admin->id, 'status' => 'qualified', 'company' => 'Harbor Homes LLC',
            'address' => '12 Bay St', 'city' => 'Tampa', 'state' => 'FL', 'zip' => '33602', 'country' => null]);
        Sanctum::actingAs($admin);
        $path = "/api/v1/leads/{$lead->id}/conversion";
        // The form starts from the lead's company and address, as the old CRM did.
        $this->getJson($path)->assertOk()->assertJsonPath('data.company', 'Harbor Homes LLC')->assertJsonPath('data.address', "12 Bay St\nTampa, FL 33602");
        $input = [
            'name' => 'Harbor Household',
            'contact' => [
                'name' => 'Harbor Owner',
                'email' => 'ALREADY@example.test',
                'password' => 'Demo Password Only!',
                'portal_enabled' => true,
            ],
        ];
        $this->postJson($path, $input)->assertUnprocessable()->assertJsonValidationErrors('contact.email');
        $this->assertDatabaseCount('customer_accounts', 0);
        $this->assertDatabaseHas('leads', ['id' => $lead->id, 'status' => 'qualified']);
        $input['contact']['email'] = 'new@example.test';
        $id = $this->postJson($path, $input)->assertCreated()->assertJsonPath('data.source_lead_id', $lead->id)->json('data.id');
        $this->postJson($path, $input)->assertOk()->assertJsonPath('data.id', $id);
        $this->getJson($path)->assertOk()->assertJsonPath('data.customer_id', $id);
        $this->assertDatabaseCount('customer_accounts', 1);
        $this->assertDatabaseCount('users', 3);
        $this->assertDatabaseHas('leads', ['id' => $lead->id, 'status' => 'won']);
    }

    public function test_disabling_portal_access_revokes_tokens_and_blocks_new_sign_ins(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $account = CustomerAccount::factory()->create();
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $token = $contact->createToken('portal-session')->plainTextToken;
        $this->withToken($admin->createToken('admin-session')->plainTextToken)
            ->patchJson("/api/v1/customers/{$account->id}/contacts/{$contact->id}", [
                'name' => $contact->name, 'email' => $contact->email, 'portal_enabled' => false, 'password' => null,
            ])->assertOk()->assertJsonPath('data.portal_enabled', false);

        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_id' => $contact->id]);
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/v1/portal/projects')->assertUnauthorized();

        $this->app['auth']->forgetGuards();
        $this->withToken($contact->fresh()->createToken('in-flight')->plainTextToken)
            ->getJson('/api/v1/portal/projects')->assertUnauthorized();

        $this->app['auth']->forgetGuards();
        $this->postJson('/api/v1/auth/login', ['email' => $contact->email, 'password' => 'password', 'area' => 'customer'])
            ->assertUnauthorized();
    }

    public function test_staff_and_customers_cannot_manage_customer_data_or_convert_leads(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $account = CustomerAccount::factory()->create();
        $lead = Lead::factory()->create(['created_by' => $admin->id]);

        foreach ([UserRole::Staff, UserRole::Customer] as $role) {
            Sanctum::actingAs(User::factory()->create(['role' => $role, 'customer_account_id' => $role === UserRole::Customer ? $account->id : null]));
            $this->getJson('/api/v1/customers')->assertForbidden();
            $this->getJson("/api/v1/customers/{$account->id}/contacts")->assertForbidden();
            $this->postJson("/api/v1/leads/{$lead->id}/conversion", [])->assertForbidden();
        }
    }
}
