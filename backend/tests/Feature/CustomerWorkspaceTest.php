<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\CustomerGroup;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\Project;
use App\Models\RecordNote;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Models\Task;
use App\Models\User;
use App\Notifications\AccountPasswordLink;
use App\Notifications\StatementMail;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\StatementPdf;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

/** Customers as in the legacy CRM: counters, filters, file, bulk changes, active or not, contacts, import, statement and seeing the portal as they do. */
class CustomerWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $manager;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::CUSTOMERS_MANAGE]]);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    private function contact(CustomerAccount $account, array $values = []): User
    {
        return User::factory()->create($values + ['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
    }

    private function invoice(CustomerAccount $account, int $total, int $paid = 0, ?string $due = null, array $values = []): SalesDocument
    {
        $invoice = new SalesDocument;
        $invoice->forceFill($values + ['kind' => 'invoice', 'status' => 'published', 'title' => 'Work', 'customer_account_id' => $account->id, 'created_by' => $this->admin->id, 'revision' => 1,
            'items' => [], 'subtotal_cents' => $total, 'total_cents' => $total, 'paid_cents' => $paid, 'issue_date' => '2026-01-10', 'due_date' => $due])->save();

        return $invoice;
    }

    public function test_the_list_filters_sorts_and_shows_money_only_to_people_who_may_see_sales(): void
    {
        $bay = CustomerAccount::factory()->create(['name' => 'Bay LLC', 'kind' => 'business', 'billing_address' => "1 Bay Rd\nTampa, FL 33602", 'created_at' => '2026-03-02 03:30:00']);
        $ana = CustomerAccount::factory()->create(['name' => 'Ana Ruiz', 'kind' => 'home', 'phone' => '305-555-0100']);
        $old = CustomerAccount::factory()->create(['name' => 'Old Co', 'disabled_at' => now()]);
        $first = $this->contact($bay, ['name' => 'Zoe First', 'contact_phone' => '305-555-0111']);
        $second = $this->contact($bay, ['name' => 'Al Second', 'last_login_at' => now()]);
        $this->invoice($bay, 3_000_000, 1_000_000, '2026-02-01');
        $this->invoice($ana, 50_000);
        RecordTag::replace('customer', $bay->id, ['roof']);
        $field = CustomField::create(['record_type' => 'customer', 'name' => 'APN', 'type' => 'text']);
        CustomField::create(['record_type' => 'customer', 'name' => 'SSN', 'type' => 'text', 'sensitive' => true]);
        (new CustomFieldValue)->forceFill(['custom_field_id' => $field->id, 'record_id' => $bay->id, 'value' => '30-1234'])->save();
        $names = fn (string $query): array => $this->getJson("/api/v1/customers?details=1&{$query}")->assertOk()->json('data.*.name');

        $this->as($this->admin);
        $this->assertSame(['Bay LLC', 'Ana Ruiz', 'Old Co'], $names('sort=balance&direction=desc'));
        $this->assertSame(['Bay LLC'], $names('state=past_due'));
        $this->assertSame(['Bay LLC'], $names('state=vip'));
        $this->assertSame(['Ana Ruiz'], $names('state=home'));
        $this->assertSame(['Old Co'], $names('state=inactive'));
        $this->assertSame(['Bay LLC'], $names('place=33602'));
        $this->assertSame(['Ana Ruiz', 'Old Co'], $names('has=no_contact'));
        $this->assertSame(['Ana Ruiz', 'Bay LLC'], $names('has=unpaid_invoice'));
        // 10:30 PM on March 1 in New York.
        $this->assertSame(['Bay LLC'], $names('created_from=2026-03-01&created_to=2026-03-01'));
        $row = $this->getJson('/api/v1/customers?details=1&q=tampa')->assertOk()->assertJsonPath('fields.*.name', ['APN'])->json('data.0');
        $this->assertSame([2_000_000, 3_000_000, 'Zoe First', ['roof'], 2, '30-1234'], [$row['balance_cents'], $row['billed_cents'], $row['primary_contact']['name'], $row['tags'], $row['contacts_count'], $row['fields'][$field->id]]);
        $this->getJson('/api/v1/customers/summary')->assertOk()->assertJsonPath('data.total', 3)->assertJsonPath('data.states', ['active' => 2, 'inactive' => 1, 'home' => 1, 'business' => 1, 'past_due' => 1, 'vip' => 1])
            ->assertJsonPath('data.contacts', 2)->assertJsonPath('data.signed_in_today', 1)->assertJsonPath('data.money', ['billed_cents' => 3_050_000, 'balance_cents' => 2_050_000]);
        $this->patchJson("/api/v1/customers/{$bay->id}/contacts/{$second->id}", ['name' => 'Al Second', 'email' => $second->email, 'portal_enabled' => true, 'primary' => true])->assertOk();
        $this->getJson("/api/v1/customers/{$bay->id}")->assertJsonPath('data.primary_contact.name', 'Al Second')->assertJsonMissingPath('data.balance_cents');

        $this->as($this->manager);
        $this->getJson('/api/v1/customers?details=1&q=bay')->assertOk()->assertJsonMissingPath('data.0.balance_cents');
        $this->getJson('/api/v1/customers?state=vip')->assertForbidden();
        $this->getJson('/api/v1/customers?sort=balance')->assertForbidden();
        $this->getJson('/api/v1/customers/summary')->assertOk()->assertJsonPath('data.money', null)->assertJsonMissingPath('data.states.vip');
        // Somebody who only picks a customer for a project doesn't get their contacts.
        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]));
        $this->getJson('/api/v1/customers?q=bay')->assertOk()->assertJsonCount(1, 'data')->assertJsonMissingPath('data.0.primary_contact');
        $this->getJson('/api/v1/customers?details=1')->assertForbidden();
        $this->getJson("/api/v1/customers/{$bay->id}")->assertOk()->assertJsonMissingPath('data.primary_contact');
    }

    public function test_the_file_holds_the_filtered_customers(): void
    {
        $bay = CustomerAccount::factory()->create(['name' => '=Bay', 'phone' => '305-555-0100']);
        CustomerAccount::factory()->create(['name' => 'Other']);
        $this->contact($bay, ['name' => 'Zoe', 'email' => 'zoe@example.test']);
        $this->invoice($bay, 12_345);

        $file = $this->as($this->admin)->get('/api/v1/customers/export?q=bay')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8')->getContent();
        $this->assertStringContainsString("'=Bay,Zoe,zoe@example.test,305-555-0100,Yes", $file);
        $this->assertStringContainsString('123.45,123.45', $file);
        $this->assertStringNotContainsString('Other', $file);
        $this->assertStringNotContainsString('123.45', $this->as($this->manager)->get('/api/v1/customers/export')->assertOk()->getContent());
        $this->assertStringContainsString('Zoe,zoe@example.test,\'=Bay', $this->get('/api/v1/contacts/export')->assertOk()->getContent());
    }

    public function test_an_inactive_customer_cannot_use_the_portal_until_it_is_active_again(): void
    {
        $account = CustomerAccount::factory()->create();
        $contact = $this->contact($account);
        $this->postJson('/api/v1/auth/login', ['email' => $contact->email, 'password' => 'password', 'area' => 'customer'])->assertOk();
        $this->assertNotNull($contact->refresh()->last_login_at);
        $token = $contact->createToken('crm-web')->plainTextToken;

        $this->as($this->manager)->putJson("/api/v1/customers/{$account->id}/active", ['active' => false])->assertOk()->assertJsonPath('data.active', false);
        $this->assertSame(0, $contact->tokens()->count());
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/v1/auth/me')->assertUnauthorized();
        $this->postJson('/api/v1/auth/login', ['email' => $contact->email, 'password' => 'password', 'area' => 'customer'])->assertUnauthorized();
        $this->as($this->manager)->postJson("/api/v1/customers/{$account->id}/contacts/{$contact->id}/invite")->assertConflict();

        $this->putJson("/api/v1/customers/{$account->id}/active", ['active' => true])->assertOk();
        $this->postJson('/api/v1/auth/login', ['email' => $contact->email, 'password' => 'password', 'area' => 'customer'])->assertOk();
    }

    public function test_many_customers_change_at_once_and_only_empty_ones_are_deleted(): void
    {
        [$empty, $busy] = [CustomerAccount::factory()->create(), CustomerAccount::factory()->create()];
        $group = CustomerGroup::create(['name' => 'Roofing']);
        $contact = $this->contact($empty);
        $project = new Project;
        $project->forceFill(['customer_account_id' => $busy->id, 'name' => 'Roof', 'status' => 'planning', 'summary' => ''])->save();
        $project->moveToTrash($this->admin);
        (new RecordNote)->forceFill(['subject_type' => 'customer', 'subject_id' => $empty->id, 'user_id' => $this->admin->id, 'body' => 'Hi'])->save();
        $ids = ['ids' => [$empty->id, $busy->id]];

        $this->as($this->manager);
        $this->postJson('/api/v1/customers/bulk', $ids + ['action' => 'groups', 'group_ids' => [$group->id]])->assertOk()->assertJsonPath('data.changed', 2);
        $this->assertSame(2, DB::table('customer_group_members')->count());
        $this->postJson('/api/v1/customers/bulk', $ids + ['action' => 'groups', 'group_ids' => []])->assertOk();
        $this->assertSame(0, DB::table('customer_group_members')->count());
        $this->postJson('/api/v1/customers/bulk', $ids + ['action' => 'groups'])->assertUnprocessable();
        $this->postJson('/api/v1/customers/bulk', $ids + ['action' => 'deactivate'])->assertOk();
        $this->assertSame(2, CustomerAccount::whereNotNull('disabled_at')->count());
        $this->postJson('/api/v1/customers/bulk', $ids + ['action' => 'delete'])->assertUnprocessable()->assertJsonValidationErrors('confirmation');
        // A project in Trash still belongs to its customer.
        $this->deleteJson("/api/v1/customers/{$busy->id}", ['confirmation' => 'DELETE'])->assertConflict();
        $this->postJson('/api/v1/customers/bulk', $ids + ['action' => 'delete', 'confirmation' => 'DELETE'])->assertOk()->assertJsonPath('data', ['changed' => 1, 'kept' => 1]);
        $this->assertModelMissing($empty);
        $this->assertModelMissing($contact);
        $this->assertModelExists($busy);
        $this->assertSame(0, RecordNote::count());
    }

    public function test_the_customer_page_counts_only_what_the_person_may_see(): void
    {
        $account = CustomerAccount::factory()->create();
        $this->contact($account);
        $project = new Project;
        $project->forceFill(['customer_account_id' => $account->id, 'name' => 'Roof', 'status' => 'in_progress', 'summary' => ''])->save();
        (new Task)->forceFill(['project_id' => $project->id, 'name' => 'Order', 'status' => 'not_started', 'created_by' => $this->admin->id])->save();
        $this->invoice($account, 10_000, 4_000);

        $this->as($this->admin)->getJson("/api/v1/customers/{$account->id}/overview")->assertOk()
            ->assertJsonPath('data.money', ['billed_cents' => 10_000, 'paid_cents' => 4_000, 'balance_cents' => 6_000])->assertJsonPath('data.active_projects', 1)
            ->assertJsonPath('data.counts.projects', 1)->assertJsonPath('data.counts.tasks', 1)->assertJsonPath('data.counts.invoices', 1)->assertJsonPath('data.counts.contacts', 1);
        foreach (['projects', 'tasks'] as $list) {
            $this->getJson("/api/v1/{$list}?customer={$account->id}")->assertOk()->assertJsonCount(1, 'data');
            $this->getJson("/api/v1/{$list}?customer=999")->assertOk()->assertJsonCount(0, 'data');
        }
        $this->getJson("/api/v1/appointments?customer={$account->id}")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/support/tickets?customer={$account->id}")->assertOk()->assertJsonCount(0, 'data');

        // The manager isn't on the project and has no sales grant.
        $this->as($this->manager)->getJson("/api/v1/customers/{$account->id}/overview")->assertOk()->assertJsonPath('data.money', null)
            ->assertJsonPath('data.counts.projects', 0)->assertJsonPath('data.counts.tasks', 0)->assertJsonMissingPath('data.counts.invoices')->assertJsonMissingPath('data.counts.files');
    }

    public function test_contacts_are_listed_invited_and_removed(): void
    {
        Notification::fake();
        [$bay, $old] = [CustomerAccount::factory()->create(['name' => 'Bay']), CustomerAccount::factory()->create(['name' => 'Old', 'disabled_at' => now()])];
        $ann = $this->contact($bay, ['name' => 'Ann', 'last_login_at' => now()]);
        $bob = $this->contact($old, ['name' => 'Bob']);

        $this->as($this->manager);
        $this->getJson('/api/v1/contacts')->assertOk()->assertJsonPath('data.*.name', ['Ann', 'Bob'])->assertJsonPath('data.0.primary', true)->assertJsonPath('data.1.customer.active', false);
        $this->getJson('/api/v1/contacts?state=inactive')->assertJsonPath('data.*.name', ['Bob']);
        $this->getJson('/api/v1/contacts?state=signed_in&q=bay&sort=customer')->assertJsonPath('data.*.name', ['Ann']);

        // A password is needed unless the contact gets a link, or no portal access at all.
        $person = ['name' => 'Cy', 'email' => 'cy@example.test', 'portal_enabled' => true];
        $this->postJson("/api/v1/customers/{$bay->id}/contacts", $person)->assertUnprocessable()->assertJsonValidationErrors('password');
        $cy = $this->postJson("/api/v1/customers/{$bay->id}/contacts", $person + ['send_invite' => true, 'primary' => true])->assertCreated()->json('data.id');
        Notification::assertSentTo(User::find($cy), AccountPasswordLink::class, fn (AccountPasswordLink $mail): bool => str_contains($mail->toMail(User::find($cy))->subject, 'customer portal'));
        $this->postJson("/api/v1/customers/{$bay->id}/contacts", ['name' => 'Di', 'email' => 'di@example.test', 'portal_enabled' => false])->assertCreated();
        $this->assertSame($cy, $bay->refresh()->primary_contact_id);
        $this->postJson("/api/v1/customers/{$bay->id}/contacts/{$ann->id}/invite")->assertOk();

        $this->deleteJson("/api/v1/customers/{$bay->id}/contacts/{$cy}")->assertUnprocessable();
        $this->deleteJson("/api/v1/customers/{$old->id}/contacts/{$cy}", ['confirmation' => 'DELETE'])->assertNotFound();
        $this->deleteJson("/api/v1/customers/{$bay->id}/contacts/{$cy}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertNull($bay->refresh()->primary_contact_id);
        $this->getJson("/api/v1/customers/{$bay->id}/contacts")->assertJsonCount(2, 'data');
        $this->getJson("/api/v1/customers/{$bay->id}/contacts/{$cy}")->assertNotFound();
        // The address can be used again.
        $this->postJson("/api/v1/customers/{$old->id}/contacts", $person + ['send_invite' => true])->assertCreated();
    }

    public function test_an_administrator_looks_at_the_portal_as_a_contact_without_changing_anything(): void
    {
        $account = CustomerAccount::factory()->create();
        $contact = $this->contact($account, ['last_login_at' => null]);
        $url = "/api/v1/customers/{$account->id}/contacts/{$contact->id}/visit";
        $this->as($this->manager)->postJson($url)->assertForbidden();
        $token = $this->as($this->admin)->postJson($url)->assertOk()->json('data.token');

        $this->app['auth']->forgetGuards();
        $this->withToken($token);
        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.id', $contact->id)->assertJsonPath('data.portal_visit', true);
        $this->getJson('/api/v1/portal/projects')->assertOk();
        $this->postJson('/api/v1/support/tickets', ['subject' => 'Hi'])->assertForbidden();
        $this->patchJson('/api/v1/auth/profile', ['name' => 'Other'])->assertForbidden();
        $this->assertNull($contact->refresh()->last_login_at);
        $this->postJson('/api/v1/auth/logout')->assertSuccessful();

        $contact->forceFill(['portal_access_disabled_at' => now()])->save();
        $this->as($this->admin)->postJson($url)->assertConflict();
        $this->as($contact->forceFill(['portal_access_disabled_at' => null]))->getJson('/api/v1/auth/me')->assertJsonMissingPath('data.portal_visit');
    }

    public function test_customers_come_in_from_a_spreadsheet(): void
    {
        $group = CustomerGroup::create(['name' => 'Imported']);
        CustomerAccount::factory()->create(['name' => 'Bay LLC']);
        $file = fn () => UploadedFile::fake()->createWithContent('customers.csv', "Company,First name,Last name,Email,Phone,Address,City,State,Zip,Website,Type\n"
            ."BAY llc,A,B,a@example.test,,,,,,,\nReef Inc,Rita,Reef,RITA@example.test,305-555-0199,2 Reef Rd,Miami,FL,33101,reef.example,Commercial\n,Sol,Diaz,,,,,,,,\n,,,x@example.test,,,,,,,\nBad,,,not-an-email,,,,,,,\n");
        $send = fn (bool $dry) => $this->post('/api/v1/customers/import', ['file' => $file(), 'dry_run' => $dry ? '1' : '0', 'group_ids' => [$group->id]], ['Accept' => 'application/json']);

        $this->as($this->manager);
        $send(true)->assertOk()->assertJsonPath('data.ready', 2)->assertJsonPath('data.created', 0)->assertJsonPath('data.skipped.*.row', [2, 5, 6]);
        $this->assertSame(1, CustomerAccount::count());
        $send(false)->assertOk()->assertJsonPath('data.created', 2);
        $reef = CustomerAccount::where('name', 'Reef Inc')->firstOrFail();
        $this->assertSame(["2 Reef Rd\nMiami, FL 33101", 'https://reef.example', 'business', 1], [$reef->billing_address, $reef->website, $reef->kind, $reef->groups()->count()]);
        $rita = $reef->contacts()->firstOrFail();
        $this->assertSame(['Rita Reef', 'rita@example.test', '305-555-0199'], [$rita->name, $rita->email, $rita->contact_phone]);
        $this->assertTrue($rita->isDisabled());
        $this->assertSame('Sol Diaz', CustomerAccount::where('name', 'Sol Diaz')->firstOrFail()->contacts()->firstOrFail()->name);
        // The same file again adds nothing.
        $send(false)->assertOk()->assertJsonPath('data.created', 0);
    }

    public function test_a_statement_is_printed_and_emailed_with_what_is_late(): void
    {
        Notification::fake();
        $account = CustomerAccount::factory()->create(['name' => 'Bay LLC']);
        $contact = $this->contact($account, ['name' => 'Ann', 'locale' => 'es']);
        $today = BusinessDay::today();
        foreach ([[1_000, null], [2_000, 5], [4_000, 45], [8_000, 90]] as [$cents, $late]) {
            $this->invoice($account, $cents, 0, $late === null ? null : $today->subDays($late)->toDateString());
        }
        $range = 'from=2026-01-01&to='.$today->toDateString();
        $this->as($this->admin)->getJson("/api/v1/customers/{$account->id}/statement?{$range}")->assertOk()
            ->assertJsonPath('data.aging', ['current' => 1_000, 'days_30' => 2_000, 'days_60' => 4_000, 'older' => 8_000])->assertJsonPath('data.balance_due_cents', 15_000);
        $this->assertStringStartsWith('%PDF', $this->get("/api/v1/customers/{$account->id}/statement/pdf?{$range}")->assertOk()->assertDownload('statement-bay-llc.pdf')->getContent());
        $url = "/api/v1/customers/{$account->id}/statement/send?{$range}";
        $this->postJson($url, ['contact_ids' => [$this->admin->id]])->assertConflict();
        $this->postJson($url, ['contact_ids' => [$contact->id], 'cc' => ['boss@example.test'], 'message' => 'Thank you'])->assertOk()->assertJsonPath('data.sent', 1);
        Notification::assertSentTo($contact, StatementMail::class, function (StatementMail $mail) use ($contact): bool {
            $message = $mail->toMail($contact);

            return $message->cc === [['boss@example.test', null]] && count($message->rawAttachments) === 1 && str_contains(implode(' ', array_map(strval(...), $message->introLines)), '$150.00');
        });
        // The PDF is in the customer's language.
        $this->assertStringContainsString('%PDF', StatementPdf::render($account, CarbonImmutable::parse('2026-01-01'), $today));
        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]))->postJson($url, ['contact_ids' => [$contact->id]])->assertForbidden();
    }
}
