<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\AgreementComment;
use App\Models\ContractType;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\Lead;
use App\Models\Project;
use App\Models\User;
use App\Notifications\AgreementMail;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** The legacy contract page around the text: summary, types, filters, CSV, copies, marking as signed, renewals, details, fields, notes and tasks. */
class ContractWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private CustomerAccount $account;

    private User $seller;

    protected function setUp(): void
    {
        parent::setUp();
        $this->account = CustomerAccount::factory()->create(['name' => 'Harbor LLC']);
        $this->seller = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        Sanctum::actingAs($this->seller);
    }

    private function contract(array $values = []): Agreement
    {
        $agreement = new Agreement;
        $agreement->forceFill($values + ['kind' => 'contract', 'created_by' => $this->seller->id, 'title' => 'Roof', 'content' => 'Terms for {client_company}', 'status' => 'draft', 'customer_account_id' => $this->account->id, 'value_cents' => 10000])->save();

        return $agreement;
    }

    private function day(int $days): string
    {
        return BusinessDay::today()->addDays($days)->toDateString();
    }

    private function signature(): string
    {
        $image = imagecreatetruecolor(300, 100);
        imagefill($image, 0, 0, imagecolorallocate($image, 255, 255, 255));
        imageline($image, 10, 80, 290, 20, imagecolorallocate($image, 0, 0, 0));
        ob_start();
        imagepng($image);

        return 'data:image/png;base64,'.base64_encode((string) ob_get_clean());
    }

    public function test_the_summary_counts_contracts_like_the_old_page_and_groups_them_by_type(): void
    {
        $roofing = ContractType::create(['name' => 'Roofing']);
        $this->contract(['ends_on' => null, 'contract_type_id' => $roofing->id]);
        $this->contract(['ends_on' => $this->day(0), 'contract_type_id' => $roofing->id, 'value_cents' => 5000]);
        $this->contract(['ends_on' => $this->day(7), 'created_at' => now()->subDays(30)]);
        $this->contract(['ends_on' => $this->day(8), 'created_at' => now()->subDays(30)]);
        $this->contract(['ends_on' => $this->day(-1), 'status' => 'accepted', 'created_at' => now()->subDays(30)]);
        $this->contract(['status' => 'void', 'value_cents' => 99999, 'created_at' => now()->subDays(30)]);
        $this->contract(['kind' => 'proposal']);
        $this->contract()->moveToTrash($this->seller);

        $this->getJson('/api/v1/contracts/summary')->assertOk()
            ->assertJsonPath('data.counts', ['active' => 4, 'expired' => 1, 'expiring' => 2, 'recent' => 2, 'waiting' => 0, 'signed' => 1, 'trash' => 1])
            ->assertJsonPath('data.types.0', ['id' => null, 'name' => null, 'count' => 3, 'value_cents' => 30000])
            ->assertJsonPath('data.types.1', ['id' => $roofing->id, 'name' => 'Roofing', 'count' => 2, 'value_cents' => 15000]);
        foreach (['active' => 4, 'expired' => 1, 'expiring' => 2, 'recent' => 2, 'signed' => 1] as $state => $total) {
            $this->getJson("/api/v1/agreements?kind=contract&state={$state}")->assertOk()->assertJsonPath('meta.total', $total);
        }
        $this->getJson("/api/v1/agreements?kind=contract&type={$roofing->id}&sort=value&direction=asc")->assertOk()->assertJsonPath('data.0.value_cents', 5000)->assertJsonPath('data.1.value_cents', 10000);
        $this->getJson('/api/v1/agreements?kind=contract&type=0')->assertJsonPath('meta.total', 4);
        $this->getJson('/api/v1/agreements?kind=contract&q=roofing')->assertJsonPath('meta.total', 2);
        $this->getJson('/api/v1/agreements?state=nonsense')->assertUnprocessable();
    }

    public function test_a_contract_number_as_shown_finds_the_contract(): void
    {
        $contract = $this->contract()->refresh();
        $this->contract(['title' => 'Other']);
        foreach ([$contract->number(), (string) $contract->id, '#'.$contract->id] as $words) {
            $this->getJson('/api/v1/agreements?kind=contract&q='.urlencode($words))->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.id', $contract->id);
        }
    }

    public function test_the_csv_file_follows_the_filters_and_cant_run_formulas(): void
    {
        $this->contract(['title' => '=HYPERLINK("x")', 'ends_on' => $this->day(3)]);
        $this->contract(['title' => 'Long gone', 'ends_on' => $this->day(-3)]);
        $csv = $this->get('/api/v1/contracts/export?state=expiring')->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8')->getContent();
        $this->assertStringContainsString("'=HYPERLINK", $csv);
        $this->assertStringContainsString('Harbor LLC', $csv);
        $this->assertStringNotContainsString('Long gone', $csv);
    }

    public function test_a_draft_saves_without_text_and_keeps_its_type_project_and_private_description(): void
    {
        $type = ContractType::create(['name' => 'Kitchen']);
        $project = Project::factory()->create(['customer_account_id' => $this->account->id]);
        $foreign = Project::factory()->create();
        $body = ['kind' => 'contract', 'title' => 'Kitchen', 'customer_account_id' => $this->account->id, 'content' => '<p><br></p>', 'content_format' => 'html',
            'contract_type_id' => $type->id, 'description' => 'Margin is thin'];
        $this->postJson('/api/v1/agreements', [...$body, 'project_id' => $foreign->id])->assertUnprocessable()->assertJsonValidationErrors('project_id');
        $id = $this->postJson('/api/v1/agreements', [...$body, 'project_id' => $project->id])->assertCreated()
            ->assertJsonPath('data.content', '')->assertJsonPath('data.type.name', 'Kitchen')->assertJsonPath('data.project.id', $project->id)->assertJsonPath('data.description', 'Margin is thin')->json('data.id');
        $this->postJson("/api/v1/agreements/{$id}/transition", ['revision' => 1, 'action' => 'send'])->assertConflict();

        $this->patchJson("/api/v1/agreements/{$id}/details", ['project_id' => $foreign->id])->assertUnprocessable();
        $this->patchJson("/api/v1/agreements/{$id}/details", ['contract_type_id' => null, 'hidden_from_customer' => true])->assertOk();
        $this->getJson("/api/v1/agreements/{$id}")->assertJsonPath('data.type', null)->assertJsonPath('data.hidden_from_customer', true)->assertJsonPath('data.project.id', $project->id);
    }

    public function test_a_sent_contract_can_be_corrected_until_it_is_signed_and_nobody_signs_text_they_have_not_seen(): void
    {
        $contract = $this->contract();
        $url = "/api/v1/agreements/{$contract->id}";
        $this->postJson("{$url}/transition", ['revision' => 1, 'action' => 'send'])->assertOk()
            ->assertJsonPath('data.content', 'Terms for Harbor LLC')->assertJsonPath('data.source', 'Terms for {client_company}');
        $public = "/api/v1/public/agreements/contract/{$contract->id}/{$contract->public_hash}";
        $page = $this->getJson($public)->assertOk()->assertJsonMissingPath('data.source')->assertJsonMissingPath('data.description')->json('data');

        $this->patchJson($url, ['revision' => 2, 'title' => 'Roof', 'content' => 'New terms for {client_company}', 'customer_account_id' => $this->account->id, 'value_cents' => 20000])->assertOk()
            ->assertJsonPath('data.status', 'sent')->assertJsonPath('data.content', 'New terms for Harbor LLC')->assertJsonPath('data.source', 'New terms for {client_company}');
        $this->patchJson($url, ['revision' => 3, 'title' => 'Roof', 'content' => '', 'customer_account_id' => $this->account->id])->assertUnprocessable()->assertJsonValidationErrors('content');

        $answer = ['decision' => 'accept', 'name' => 'Hana Harbor', 'signature' => $this->signature(), 'agree' => true];
        $this->postJson("{$public}/answer", [...$answer, 'version' => $page['version']])->assertConflict();
        $this->postJson("{$public}/answer", [...$answer, 'version' => $this->getJson($public)->json('data.version')])->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->patchJson($url, ['revision' => 4, 'title' => 'Roof', 'content' => 'x', 'customer_account_id' => $this->account->id])->assertConflict();
        // Private details can still change on a signed contract.
        $this->patchJson("{$url}/details", ['description' => 'Filed'])->assertOk();
    }

    public function test_a_hidden_contract_is_nowhere_for_the_customer(): void
    {
        Notification::fake();
        $contract = $this->contract(['status' => 'sent', 'sent_at' => now()]);
        $public = "/api/v1/public/agreements/contract/{$contract->id}/{$contract->public_hash}";
        $this->getJson($public)->assertOk();
        $this->patchJson("/api/v1/agreements/{$contract->id}/details", ['hidden_from_customer' => true])->assertOk();
        $this->getJson("/api/v1/agreements/{$contract->id}")->assertJsonMissingPath('data.public_path');
        $this->postJson("/api/v1/agreements/{$contract->id}/send")->assertConflict();
        foreach (['', '/pdf', '/comments'] as $page) {
            $this->getJson($public.$page)->assertNotFound();
        }
        $this->postJson("{$public}/answer", ['decision' => 'decline'])->assertNotFound();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id, 'portal_permissions' => PortalPermissions::keys()]));
        $this->getJson('/api/v1/portal/agreements')->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson("/api/v1/portal/agreements/{$contract->id}")->assertNotFound();
        $this->getJson("/api/v1/portal/agreements/{$contract->id}/comments")->assertNotFound();
        Notification::assertNothingSent();
    }

    public function test_the_email_goes_to_the_chosen_contacts_with_a_note_copies_and_the_pdf(): void
    {
        Notification::fake();
        $contact = fn (CustomerAccount $account, array $rights): User => User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => $rights]);
        $owner = $contact($this->account, PortalPermissions::keys());
        $partner = $contact($this->account, []);
        $stranger = $contact(CustomerAccount::factory()->create(), PortalPermissions::keys());
        $contract = $this->contract(['status' => 'sent', 'sent_at' => now()]);
        $url = "/api/v1/agreements/{$contract->id}/send";
        $this->postJson($url, ['cc' => ['not an email']])->assertUnprocessable();
        $this->postJson($url, ['contact_ids' => [$stranger->id]])->assertConflict();
        $this->postJson($url, ['contact_ids' => [$partner->id, $stranger->id], 'cc' => ['office@example.test'], 'message' => "Please <b>sign</b>\n\nThanks", 'attach_pdf' => true])->assertOk()->assertJsonPath('data.sent', 1);
        Notification::assertNotSentTo([$owner, $stranger], AgreementMail::class);
        Notification::assertSentTo($partner, AgreementMail::class, function (AgreementMail $mail) use ($partner): bool {
            $message = $mail->toMail($partner);
            $this->assertSame([['office@example.test', null]], $message->cc);
            $this->assertStringContainsString('Please &lt;b&gt;sign&lt;/b&gt;', implode(' ', array_map(strval(...), $message->introLines)));
            $this->assertSame('application/pdf', $message->rawAttachments[0]['options']['mime']);

            return true;
        });
    }

    public function test_staff_mark_a_paper_contract_as_signed_and_take_it_back(): void
    {
        $contract = $this->contract();
        $url = "/api/v1/agreements/{$contract->id}/mark-signed";
        $this->postJson($url, ['revision' => 1, 'signed' => true])->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->getJson("/api/v1/agreements/{$contract->id}")->assertJsonPath('data.marked_signed_by', $this->seller->name)->assertJsonPath('data.content', 'Terms for Harbor LLC')->assertJsonPath('data.signature', null);
        $this->get("/api/v1/agreements/{$contract->id}/pdf")->assertOk();
        $this->postJson($url, ['revision' => 2, 'signed' => false])->assertOk()->assertJsonPath('data.status', 'draft');
        $this->getJson("/api/v1/agreements/{$contract->id}")->assertJsonPath('data.content', 'Terms for {client_company}');

        // One the customer signed keeps their signature.
        $signed = $this->contract(['status' => 'accepted', 'accepted_at' => now(), 'signer_name' => 'Hana', 'signature' => $this->signature()]);
        $this->postJson("/api/v1/agreements/{$signed->id}/mark-signed", ['revision' => 1, 'signed' => false])->assertConflict();
    }

    public function test_a_renewal_changes_the_term_keeps_history_and_asks_for_a_new_signature_unless_told_otherwise(): void
    {
        $contract = $this->contract(['status' => 'accepted', 'content' => 'For Harbor LLC until 01/01/2027', 'source_content' => 'For {client_company} until {contract_dateend}', 'sent_at' => now(), 'accepted_at' => now(),
            'signer_name' => 'Hana Harbor', 'signature' => $this->signature(), 'starts_on' => '2026-01-01', 'ends_on' => '2027-01-01']);
        $url = "/api/v1/agreements/{$contract->id}";
        $this->postJson("{$url}/renewals", ['revision' => 1, 'starts_on' => '2027-01-01', 'ends_on' => '2026-01-01', 'value_cents' => 1])->assertUnprocessable();
        $this->postJson("{$url}/renewals", ['revision' => 1, 'starts_on' => '2027-01-01', 'ends_on' => '2028-01-01', 'value_cents' => 20000, 'keep_signature' => true])->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->postJson("{$url}/renewals", ['revision' => 2, 'starts_on' => '2028-01-01', 'ends_on' => '2029-02-03', 'value_cents' => 30000])->assertOk()->assertJsonPath('data.status', 'sent');
        $contract->refresh();
        $this->assertNull($contract->signature);
        $this->assertSame('For Harbor LLC until 02/03/2029', $contract->content);
        $this->assertStringContainsString('Hana Harbor', AgreementComment::query()->where('agreement_id', $contract->id)->sole()->body);

        $history = $this->getJson("{$url}/renewals")->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.old_value_cents', 20000)->assertJsonPath('data.1.signature_kept', true)->json('data');
        $this->deleteJson("{$url}/renewals/{$history[1]['id']}", ['confirmation' => 'DELETE'])->assertConflict();
        $this->deleteJson("{$url}/renewals/{$history[0]['id']}")->assertUnprocessable();
        $this->deleteJson("{$url}/renewals/{$history[0]['id']}", ['confirmation' => 'DELETE'])->assertOk();
        $this->assertSame('2028-01-01', $contract->refresh()->ends_on->toDateString());
        $this->assertSame('For Harbor LLC until 01/01/2028', $contract->content);
    }

    public function test_a_copy_is_a_fresh_draft_with_fields_tags_and_files(): void
    {
        Storage::fake('local');
        $field = CustomField::create(['record_type' => 'contract', 'name' => 'Down', 'type' => 'text', 'position' => 1]);
        $contract = $this->contract(['status' => 'accepted', 'content' => 'Filled', 'source_content' => 'Raw {contract_down}', 'accepted_at' => now(), 'signature' => 'x', 'signer_name' => 'Hana', 'starts_on' => '2026-01-01', 'ends_on' => '2026-01-31']);
        CustomFieldValue::create(['custom_field_id' => $field->id, 'record_id' => $contract->id, 'value' => '$500']);
        $file = new CustomerFile(['customer_account_id' => $this->account->id, 'uploaded_by' => $this->seller->id, 'name' => 'Plan.pdf', 'blob_id' => 'blob-one', 'size' => 4, 'customer_visible' => true, 'customer_upload' => false]);
        $file->forceFill(['agreement_id' => $contract->id])->save();
        Storage::disk('local')->put($file->storagePath(), 'plan');

        $id = $this->postJson("/api/v1/agreements/{$contract->id}/copy")->assertCreated()->json('data.id');
        $copy = Agreement::findOrFail($id);
        $this->assertSame(['draft', 'Raw {contract_down}', 'Roof (copy)', null, null], [$copy->status, $copy->content, $copy->title, $copy->signature, $copy->signer_name]);
        $this->assertNotSame($contract->public_hash, $copy->public_hash);
        $this->assertSame([$this->day(0), $this->day(30)], [$copy->starts_on->toDateString(), $copy->ends_on->toDateString()]);
        $this->assertSame('$500', CustomFieldValue::query()->where('record_id', $id)->sole()->value);
        $new = CustomerFile::query()->where('agreement_id', $id)->sole();
        $this->assertFalse($new->customer_visible);
        $this->assertSame('plan', Storage::disk('local')->get($new->storagePath()));
        $this->assertNotSame($file->storagePath(), $new->storagePath());
    }

    public function test_the_fields_in_the_text_are_listed_with_what_they_will_say(): void
    {
        $field = CustomField::create(['record_type' => 'contract', 'name' => 'Down payment', 'type' => 'text', 'position' => 1]);
        $contract = $this->contract(['content' => '{client_company} pays {contract_down_payment} to {companyname}. {unknown_thing} {customer_initials} {client_company}']);
        $this->getJson("/api/v1/agreements/{$contract->id}/fields")->assertOk()->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.value', 'Harbor LLC')->assertJsonPath('data.0.field', null)
            ->assertJsonPath('data.1.key', 'contract_down_payment')->assertJsonPath('data.1.value', '')->assertJsonPath('data.1.field.id', $field->id)->assertJsonPath('data.1.on', 'contract')
            ->assertJsonPath('meta.preview', fn (string $text): bool => str_starts_with($text, 'Harbor LLC pays  to ') && str_contains($text, '{unknown_thing}'));
    }

    public function test_types_notes_and_tasks(): void
    {
        $id = $this->postJson('/api/v1/contract-types', ['name' => 'Roofing'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/contract-types', ['name' => 'Roofing'])->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->patchJson("/api/v1/contract-types/{$id}", ['name' => 'Roofs'])->assertOk();
        $contract = $this->contract(['contract_type_id' => $id]);
        $this->getJson('/api/v1/contract-types')->assertJsonPath('data.0.agreements_count', 1);
        $this->deleteJson("/api/v1/contract-types/{$id}")->assertUnprocessable();
        $this->deleteJson("/api/v1/contract-types/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertNull($contract->refresh()->contract_type_id);

        $this->postJson('/api/v1/record-notes', ['subject_type' => 'agreement', 'subject_id' => $contract->id, 'body' => 'Call first'])->assertCreated();
        $this->getJson("/api/v1/record-notes?subject_type=agreement&subject_id={$contract->id}")->assertJsonCount(1, 'data');
        $task = ['name' => 'Order shingles', 'status' => 'not_started', 'client_visible' => false, 'agreement_id' => $contract->id];
        $this->postJson('/api/v1/tasks', $task)->assertCreated();
        $this->getJson("/api/v1/agreements/{$contract->id}/tasks")->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Order shingles');

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]));
        $this->postJson('/api/v1/tasks', $task)->assertNotFound();
        $this->getJson("/api/v1/record-notes?subject_type=agreement&subject_id={$contract->id}")->assertNotFound();
    }

    public function test_the_writer_and_account_managers_hear_once_that_a_contract_ends_soon(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff]);
        $this->account->managers()->attach($manager);
        $contract = $this->contract(['ends_on' => $this->day(5), 'status' => 'accepted']);
        $this->contract(['ends_on' => $this->day(20)]);
        $this->contract(['ends_on' => $this->day(-2)]);
        $this->artisan('crm:contract-expiry')->assertSuccessful();
        $this->artisan('crm:contract-expiry')->assertSuccessful();
        $alerts = CrmNotification::query()->where('kind', 'agreement.expiring')->get();
        $this->assertEqualsCanonicalizing([$this->seller->id, $manager->id], $alerts->pluck('user_id')->all());
        $this->assertSame("/admin/agreements/{$contract->id}", $alerts[0]->url);
    }

    public function test_staff_who_only_see_sales_can_read_but_not_change(): void
    {
        $contract = $this->contract();
        $this->seller->forceFill(['permissions' => [Permissions::SALES_VIEW]])->save();
        Sanctum::actingAs($this->seller->refresh());
        foreach (['contracts/summary', 'contracts/export', 'contract-types', "agreements/{$contract->id}/fields", "agreements/{$contract->id}/tasks", "agreements/{$contract->id}/renewals"] as $path) {
            $this->getJson("/api/v1/{$path}")->assertOk();
        }
        $this->postJson('/api/v1/contract-types', ['name' => 'X'])->assertForbidden();
        $this->patchJson("/api/v1/agreements/{$contract->id}/details", [])->assertForbidden();
        foreach (['copy', 'mark-signed', 'renewals'] as $action) {
            $this->postJson("/api/v1/agreements/{$contract->id}/{$action}")->assertForbidden();
        }
    }

    public function test_the_company_fields_save_with_the_contract_or_not_at_all(): void
    {
        $deposit = CustomField::create(['record_type' => 'contract', 'name' => 'Down Payment', 'type' => 'number', 'position' => 1]);
        $body = ['kind' => 'contract', 'title' => 'Deck', 'content' => 'Deposit: {contract_down_payment}', 'customer_account_id' => $this->account->id];

        $this->getJson('/api/v1/custom-field-values?record_type=contract')->assertOk()->assertJsonPath('data.0.id', $deposit->id)->assertJsonPath('data.0.editable', true);
        $this->postJson('/api/v1/agreements', $body + ['custom_fields' => [$deposit->id => 'lots']])->assertUnprocessable()->assertJsonValidationErrors("values.{$deposit->id}");
        $this->assertSame(0, Agreement::query()->count());
        $id = $this->postJson('/api/v1/agreements', $body + ['custom_fields' => [$deposit->id => '500']])->assertCreated()->json('data.id');
        $this->assertSame('500', CustomFieldValue::query()->where('record_id', $id)->value('value'));

        // Sent, then corrected: the customer reads the new value at once.
        $this->postJson("/api/v1/agreements/{$id}/transition", ['revision' => 1, 'action' => 'send'])->assertOk()->assertJsonPath('data.content', 'Deposit: 500');
        $this->putJson('/api/v1/custom-field-values', ['record_type' => 'contract', 'record_id' => $id, 'values' => [$deposit->id => '750']])->assertOk();
        $this->getJson("/api/v1/agreements/{$id}")->assertJsonPath('data.content', 'Deposit: 750')->assertJsonPath('data.source', 'Deposit: {contract_down_payment}');
        $this->account->update(['name' => 'Renamed LLC']);
        $this->getJson("/api/v1/agreements/{$id}/fields")->assertJsonPath('meta.outdated', false);
    }

    public function test_the_form_offers_the_customers_projects_and_contacts(): void
    {
        $mine = Project::factory()->create(['customer_account_id' => $this->account->id]);
        Project::factory()->create();

        $this->getJson('/api/v1/contracts/options')->assertOk()->assertJsonPath('data.projects', []);
        $this->getJson("/api/v1/contracts/options?customer={$this->account->id}")->assertOk()->assertJsonCount(1, 'data.projects')->assertJsonPath('data.projects.0.id', $mine->id);
    }

    public function test_the_workflow_labels_move_a_contract_without_emailing(): void
    {
        Notification::fake();
        $contract = $this->contract()->refresh();
        $move = fn (string $action, int $revision) => $this->postJson("/api/v1/agreements/{$contract->id}/transition", ['revision' => $revision, 'action' => $action]);
        $move('decline', 1)->assertConflict();
        $move('send', 1)->assertOk()->assertJsonPath('data.status', 'sent')->assertJsonPath('data.content', 'Terms for Harbor LLC');
        $move('draft', 2)->assertOk()->assertJsonPath('data.status', 'draft')->assertJsonPath('data.content', 'Terms for {client_company}')->assertJsonPath('data.sent_at', null);
        $move('send', 3)->assertOk();
        $move('decline', 4)->assertOk()->assertJsonPath('data.status', 'declined');
        $move('draft', 5)->assertOk()->assertJsonPath('data.declined_at', null);
        Notification::assertNothingSent();

        // A signature only comes off through "Clear signature".
        $signed = $this->contract(['status' => 'void', 'signature' => $this->signature(), 'voided_at' => now()])->refresh();
        $this->postJson("/api/v1/agreements/{$signed->id}/transition", ['revision' => 1, 'action' => 'draft'])->assertConflict();
    }

    public function test_the_list_shows_company_fields_as_columns_and_filters_like_the_old_page(): void
    {
        $city = CustomField::create(['record_type' => 'contract', 'name' => 'Property City', 'type' => 'text', 'position' => 1]);
        $code = CustomField::create(['record_type' => 'contract', 'name' => 'Gate code', 'type' => 'text', 'position' => 2, 'sensitive' => true]);
        $roof = ContractType::create(['name' => 'Roofing']);
        $first = $this->contract(['title' => 'First', 'starts_on' => '2025-03-01', 'ends_on' => '2025-06-01', 'contract_type_id' => $roof->id, 'value_cents' => 500000]);
        $open = $this->contract(['title' => 'Open', 'starts_on' => '2026-03-01']);
        CustomFieldValue::create(['custom_field_id' => $city->id, 'record_id' => $first->id, 'value' => 'Tampa']);
        CustomFieldValue::create(['custom_field_id' => $code->id, 'record_id' => $first->id, 'value' => '4321']);

        $list = $this->getJson('/api/v1/agreements?kind=contract&with_fields=1&sort=ends_on&direction=asc&per_page=500')->assertOk()
            ->assertJsonCount(1, 'fields')->assertJsonPath('fields.0.name', 'Property City')
            ->assertJsonPath('data.0.title', 'First')->assertJsonPath("data.0.fields.{$city->id}", 'Tampa')->assertJsonPath('data.1.title', 'Open');
        $this->assertStringNotContainsString('4321', $list->content());
        $only = fn (string $query): array => $this->getJson('/api/v1/agreements?kind=contract&'.$query)->assertOk()->json('data.*.title');
        $this->assertSame(['First'], $only('year=2025'));
        $this->assertSame(['Open'], $only('types[]=0'));
        $this->assertSame(['Open', 'First'], $only('types[]=0&types[]='.$roof->id));
        $this->assertSame(['First'], $only('value_min=400000'));
        $this->assertSame(['First'], $only('ends_from=2025-01-01&ends_to=2025-12-31'));
        $this->assertSame([], $only('state=marked'));
        $this->assertSame(['First'], $only('state=expired&signature=unsigned'));
        $this->assertSame([], $only('state=expired&signature=signed'));
        $this->assertNotNull($open);
    }

    public function test_a_leads_page_lists_only_that_leads_proposals(): void
    {
        $lead = Lead::factory()->create();
        $this->contract(['kind' => 'proposal', 'title' => 'For the lead', 'customer_account_id' => null, 'lead_id' => $lead->id]);
        $this->contract(['kind' => 'proposal', 'title' => 'For a customer']);
        $this->getJson("/api/v1/agreements?kind=proposal&lead={$lead->id}")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'For the lead');
    }

    public function test_the_fields_say_what_the_form_holds_before_it_is_saved(): void
    {
        $deposit = CustomField::create(['record_type' => 'contract', 'name' => 'Down Payment', 'type' => 'number', 'position' => 1]);
        $balance = CustomField::create(['record_type' => 'contract', 'name' => 'Contract Balance', 'type' => 'number', 'position' => 2]);
        $type = ContractType::create(['name' => 'Roofing']);
        $form = ['kind' => 'contract', 'customer_account_id' => $this->account->id, 'title' => 'New roof', 'value_cents' => 1250000, 'starts_on' => '2027-01-15', 'contract_type_id' => $type->id,
            'description' => "Line 1\nLine 2", 'custom_fields' => [$deposit->id => '5000', $balance->id => '7500']];

        $live = $this->postJson('/api/v1/contracts/live-fields', $form)->assertOk()->json('data');
        $this->assertSame(['Harbor LLC', '$12,500.00', '01/15/2027', 'Roofing', "Line 1\nLine 2", '5000'],
            array_map(fn (string $name): string => $live[$name]['value'], ['client_company', 'contract_contract_value', 'contract_datestart', 'contract_type', 'contract_description', 'contract_down_payment']));
        // The names the old templates use for the same fields.
        $this->assertSame('7500', $live['contracts_remaining']['value']);
        $this->assertSame([$deposit->id, 'contract'], [$live['contract_down_payment']['field'], $live['contract_down_payment']['on']]);
        $this->assertSame([null, 'customer'], [$live['client_company']['field'], $live['client_company']['on']]);
        $this->assertArrayNotHasKey('contracts_terms', $live);
        $this->assertArrayNotHasKey('customer_initials', $live);
        $this->assertSame(0, Agreement::query()->count());
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]));
        $this->postJson('/api/v1/contracts/live-fields', $form)->assertForbidden();
    }

    public function test_field_names_ignore_case_and_drawn_initials_go_into_the_text(): void
    {
        $contract = $this->contract(['content_format' => 'html', 'description' => "A <b>\nB", 'content' => '<p>{Client_Company}: {contract_description} {C_initial} {customer_initials} {mystery}</p>'])->refresh();
        $this->getJson("/api/v1/agreements/{$contract->id}/fields")->assertOk()->assertJsonPath('meta.unknown', ['mystery']);
        $this->postJson("/api/v1/agreements/{$contract->id}/transition", ['revision' => 1, 'action' => 'send'])->assertOk()
            ->assertJsonPath('data.content', '<p>Harbor LLC: A &lt;b&gt;<br>B {C_initial} {customer_initials} {mystery}</p>')->assertJsonPath('data.asks_initials', true);

        $link = "/api/v1/public/agreements/contract/{$contract->id}/{$contract->public_hash}/answer";
        $answer = ['decision' => 'accept', 'name' => 'Jamie Morgan', 'agree' => true, 'signature' => $this->signature(), 'initials' => 'JLM'];
        $this->postJson($link, $answer + ['initials_image' => 'data:image/png;base64,AAAA'])->assertUnprocessable()->assertJsonValidationErrors('initials_image');
        $drawn = $this->signature();
        $this->postJson($link, $answer + ['initials_image' => $drawn])->assertOk();
        $contract->refresh();
        $this->assertSame(2, substr_count($contract->content, '<img src="'.$drawn.'" alt="JLM" style="height: 28px">'));
        $this->assertSame($drawn, $contract->initials_image);
        $this->get("/api/v1/agreements/{$contract->id}/pdf")->assertOk();
    }

    public function test_a_contract_becomes_a_project_of_the_same_customer(): void
    {
        $this->seller->forceFill(['permissions' => [Permissions::SALES_MANAGE, Permissions::PROJECTS_MANAGE]])->save();
        $contract = $this->contract();
        $body = ['name' => 'Roof', 'summary' => 'New roof', 'status' => 'planning', 'client_visible' => false, 'agreement_id' => $contract->id];
        $this->postJson('/api/v1/projects', $body + ['customer_account_id' => CustomerAccount::factory()->create()->id])->assertUnprocessable();
        $this->assertSame(0, Project::query()->count());
        $id = $this->postJson('/api/v1/projects', $body + ['customer_account_id' => $this->account->id])->assertCreated()->json('data.id');
        $this->assertSame($id, $contract->refresh()->project_id);
    }
}
