<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Each customer contact sees only the portal areas their own rights cover, as in the legacy CRM. */
class ContactPortalPermissionsTest extends TestCase
{
    use RefreshDatabase;

    private CustomerAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        $this->account = CustomerAccount::factory()->create();
    }

    private function contact(array $rights): User
    {
        return User::factory()->create([
            'role' => UserRole::Customer, 'customer_account_id' => $this->account->id, 'portal_permissions' => $rights,
        ]);
    }

    private function document(string $kind): SalesDocument
    {
        $document = new SalesDocument;
        $document->forceFill([
            'customer_account_id' => $this->account->id, 'created_by' => User::factory()->create(['role' => UserRole::Admin])->id,
            'kind' => $kind, 'status' => 'published', 'title' => ucfirst($kind), 'revision' => 1, 'published_at' => now(),
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 1000]],
            'subtotal_cents' => 1000, 'discount_cents' => 0, 'tax_basis_points' => 0, 'tax_cents' => 0, 'total_cents' => 1000, 'paid_cents' => 0,
            'issue_date' => now()->toDateString(),
        ])->save();

        return $document;
    }

    private function signIn(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('test')->plainTextToken);
    }

    public function test_a_site_worker_contact_cannot_see_the_accounts_invoices_or_estimates(): void
    {
        $invoice = $this->document('invoice');
        $estimate = $this->document('estimate');
        $project = Project::factory()->create(['customer_account_id' => $this->account->id]);

        $this->signIn($this->contact(['projects', 'support']));
        $this->getJson('/api/v1/portal/documents')->assertForbidden();
        $this->getJson('/api/v1/portal/documents/'.$invoice->id)->assertForbidden();
        $this->getJson('/api/v1/portal/documents/'.$estimate->id)->assertForbidden();
        $this->getJson('/api/v1/portal/projects/'.$project->id)->assertOk();
        $this->getJson('/api/v1/support/tickets')->assertOk();
        $this->getJson('/api/v1/auth/me')->assertJsonPath('data.portal_permissions', ['projects', 'support']);
    }

    public function test_document_rights_are_per_kind(): void
    {
        $invoice = $this->document('invoice');
        $estimate = $this->document('estimate');

        $this->signIn($this->contact(['estimates']));
        $this->getJson('/api/v1/portal/documents')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $estimate->id);
        $this->getJson('/api/v1/portal/documents?kind=invoice')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/portal/documents/'.$invoice->id)->assertNotFound();
        $this->getJson('/api/v1/portal/documents/'.$estimate->id)->assertOk();

        $this->signIn($this->contact(['invoices']));
        $this->getJson('/api/v1/portal/documents')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $invoice->id);
        $this->getJson('/api/v1/portal/documents/'.$estimate->id)->assertNotFound();
    }

    public function test_billing_contact_without_project_or_support_rights_is_kept_out_of_them(): void
    {
        $project = Project::factory()->create(['customer_account_id' => $this->account->id]);
        $this->signIn($this->contact(['invoices']));

        $this->getJson('/api/v1/portal/projects')->assertForbidden();
        $this->getJson('/api/v1/portal/projects/'.$project->id)->assertForbidden();
        $this->getJson('/api/v1/portal/projects/'.$project->id.'/milestones')->assertForbidden();
        $this->getJson('/api/v1/support/tickets')->assertForbidden();
        $this->postJson('/api/v1/support/tickets', ['subject' => 'Hi', 'message' => 'Hello'])->assertForbidden();
    }

    public function test_a_contact_with_no_rights_sees_nothing(): void
    {
        $this->document('invoice');
        $this->signIn($this->contact([]));

        $this->getJson('/api/v1/portal/documents')->assertForbidden();
        $this->getJson('/api/v1/portal/projects')->assertForbidden();
        $this->getJson('/api/v1/support/tickets')->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.portal_permissions', []);
    }

    public function test_staff_set_rights_per_contact_and_new_contacts_default_to_all(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::CUSTOMERS_MANAGE]]);
        $this->signIn($manager);
        $base = '/api/v1/customers/'.$this->account->id.'/contacts';
        $contact = ['name' => 'Sam Site', 'email' => 'sam@example.test', 'portal_enabled' => true, 'password' => 'A-long-password-2026'];

        $all = $this->postJson($base, $contact)->assertCreated();
        $this->assertSame(['projects', 'invoices', 'estimates', 'support', 'contracts', 'proposals'], $all->json('data.portal_permissions'));

        $limited = $this->postJson($base, ['email' => 'lee@example.test', 'portal_permissions' => ['support', 'projects']] + $contact)
            ->assertCreated()->assertJsonPath('data.portal_permissions', ['projects', 'support']);

        $this->patchJson($base.'/'.$limited->json('data.id'), ['email' => 'lee@example.test', 'portal_permissions' => ['invoices', 'admin']] + $contact)
            ->assertUnprocessable()->assertJsonValidationErrors('portal_permissions.1');
        $this->patchJson($base.'/'.$limited->json('data.id'), ['email' => 'lee@example.test', 'portal_permissions' => []] + $contact)
            ->assertOk()->assertJsonPath('data.portal_permissions', []);
        // Leaving the field out of an edit keeps the contact's current rights.
        unset($contact['password']);
        $this->patchJson($base.'/'.$all->json('data.id'), $contact)->assertOk()->assertJsonCount(6, 'data.portal_permissions');
    }

    public function test_staff_never_gain_portal_rights(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff, 'portal_permissions' => ['invoices']]);
        $this->signIn($staff);

        $this->getJson('/api/v1/portal/documents')->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertJsonPath('data.portal_permissions', []);
    }
}
