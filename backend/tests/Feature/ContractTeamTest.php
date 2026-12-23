<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\AgreementPdf;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Who works on a contract and who may open it, its milestones, exhibits, invoices, videos and the preview before it is sent. */
class ContractTeamTest extends TestCase
{
    use RefreshDatabase;

    private CustomerAccount $account;

    private User $seller;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->account = CustomerAccount::factory()->create(['name' => 'Harbor LLC']);
        $this->seller = $this->staff([Permissions::SALES_MANAGE]);
        Sanctum::actingAs($this->seller);
    }

    /** @param list<string> $permissions */
    private function staff(array $permissions): User
    {
        return User::factory()->create(['role' => UserRole::Staff, 'permissions' => $permissions]);
    }

    private function contract(array $values = []): Agreement
    {
        $agreement = new Agreement;
        $agreement->forceFill($values + ['kind' => 'contract', 'created_by' => $this->seller->id, 'title' => 'Roof', 'content' => 'Terms for {client_company}', 'status' => 'draft', 'customer_account_id' => $this->account->id, 'value_cents' => 100000])->save();

        return $agreement;
    }

    private function attach(Agreement $contract, array $values = [], string $name = 'exhibit-a.pdf'): int
    {
        return $this->postJson("/api/v1/records/agreement/{$contract->id}/files", $values + ['file' => UploadedFile::fake()->create($name, 20, 'application/pdf')])->assertCreated()->json('data.id');
    }

    private function signature(): string
    {
        $image = imagecreatetruecolor(300, 100);
        imagefill($image, 0, 0, imagecolorallocate($image, 255, 255, 255));
        imageline($image, 10, 80, 280, 20, imagecolorallocate($image, 0, 0, 0));
        ob_start();
        imagepng($image);

        return 'data:image/png;base64,'.base64_encode((string) ob_get_clean());
    }

    public function test_staff_are_assigned_told_and_found_by_the_filter(): void
    {
        $viewer = $this->staff([Permissions::SALES_VIEW]);
        $outsider = $this->staff([Permissions::PROJECTS_MANAGE]);
        $contract = $this->contract();
        $other = $this->contract(['title' => 'Fence']);

        $this->assertEqualsCanonicalizing([$this->seller->id, $viewer->id], array_column($this->getJson('/api/v1/contracts/options')->assertOk()->json('data.staff'), 'id'));
        $this->patchJson("/api/v1/agreements/{$contract->id}/details", ['assignee_ids' => [$outsider->id]])->assertUnprocessable()->assertJsonValidationErrors('assignee_ids');
        $this->patchJson("/api/v1/agreements/{$contract->id}/details", ['assignee_ids' => [$viewer->id, $this->seller->id]])->assertOk();
        $this->getJson("/api/v1/agreements/{$contract->id}")->assertOk()->assertJsonCount(2, 'data.assignees');
        // The person who did it isn't told about their own change.
        $this->assertSame([$viewer->id], CrmNotification::query()->where('kind', 'agreement.assigned')->pluck('user_id')->all());
        // Saving the same people again tells nobody, and a save that doesn't mention them keeps them.
        $this->patchJson("/api/v1/agreements/{$contract->id}/details", ['assignee_ids' => [$viewer->id, $this->seller->id]])->assertOk();
        $this->patchJson("/api/v1/agreements/{$contract->id}/details", ['description' => 'Gate code'])->assertOk();
        $this->assertSame(1, CrmNotification::query()->where('kind', 'agreement.assigned')->count());

        $this->assertSame([$contract->id], array_column($this->getJson("/api/v1/agreements?kind=contract&assigned={$viewer->id}")->assertOk()->json('data'), 'id'));
        $this->assertStringContainsString($viewer->name, $this->get("/api/v1/contracts/export?assigned={$viewer->id}")->assertOk()->getContent());
        $copy = $this->postJson("/api/v1/agreements/{$contract->id}/copy")->assertCreated()->json('data.id');
        $this->getJson("/api/v1/agreements/{$copy}")->assertJsonCount(2, 'data.assignees');
        $this->getJson("/api/v1/agreements/{$other->id}")->assertJsonCount(0, 'data.assignees');
        // The form saves them together with the rest.
        $new = $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'Deck', 'customer_account_id' => $this->account->id, 'assignee_ids' => [$viewer->id], 'restricted' => true])->assertCreated();
        $new->assertJsonPath('data.restricted', true)->assertJsonPath('data.assignees.0.id', $viewer->id);
    }

    public function test_a_restricted_contract_is_closed_to_other_staff_everywhere(): void
    {
        $member = $this->staff([Permissions::SALES_VIEW, Permissions::FILES_MANAGE]);
        $other = $this->staff([Permissions::SALES_MANAGE, Permissions::FILES_MANAGE]);
        $contract = $this->contract(['title' => 'Private roof']);
        $file = $this->attach($contract, ['customer_visible' => true]);
        $invoice = $this->postJson('/api/v1/sales/documents', ['kind' => 'invoice', 'title' => 'Deposit', 'customer_account_id' => $this->account->id, 'agreement_id' => $contract->id, 'items' => [['description' => 'Deposit', 'quantity' => 1, 'unit_cents' => 5000]]])->assertCreated()->json('data.id');
        $this->patchJson("/api/v1/agreements/{$contract->id}/details", ['assignee_ids' => [$member->id], 'restricted' => true])->assertOk();

        Sanctum::actingAs($other);
        foreach (['', '/preview', '/pdf', '/fields', '/tasks', '/renewals', '/comments', '/milestones', '/documents'] as $path) {
            $this->getJson("/api/v1/agreements/{$contract->id}{$path}")->assertNotFound();
        }
        $this->patchJson("/api/v1/agreements/{$contract->id}/details", ['restricted' => false])->assertNotFound();
        $this->postJson("/api/v1/agreements/{$contract->id}/copy")->assertNotFound();
        $this->deleteJson("/api/v1/agreements/{$contract->id}", ['revision' => 1, 'confirmation' => 'DELETE'])->assertNotFound();
        $this->getJson("/api/v1/records/agreement/{$contract->id}/files")->assertNotFound();
        $this->getJson("/api/v1/record-notes?subject_type=agreement&subject_id={$contract->id}")->assertNotFound();
        $this->getJson("/api/v1/record-tags/record?record_type=contract&record_id={$contract->id}")->assertNotFound();
        $this->getJson("/api/v1/custom-field-values?record_type=contract&record_id={$contract->id}")->assertNotFound();
        $this->getJson('/api/v1/agreements?kind=contract')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/contracts/summary')->assertOk()->assertJsonPath('data.counts.active', 0);
        $this->assertStringNotContainsString('Private roof', $this->get('/api/v1/contracts/export')->assertOk()->getContent());
        // Nor through the customer's files or the invoice.
        $this->getJson("/api/v1/files?customer_account_id={$this->account->id}")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/files/{$file}/download")->assertNotFound();
        $this->patchJson("/api/v1/files/{$file}/sharing", ['customer_visible' => false])->assertNotFound();
        $this->deleteJson("/api/v1/files/{$file}", ['confirmation' => 'DELETE'])->assertNotFound();
        $this->getJson("/api/v1/sales/documents/{$invoice}")->assertOk()->assertJsonMissingPath('data.contract');

        Sanctum::actingAs($member);
        $this->getJson("/api/v1/agreements/{$contract->id}")->assertOk();
        $this->getJson('/api/v1/agreements?kind=contract')->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/files?customer_account_id={$this->account->id}")->assertJsonCount(1, 'data');
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->getJson("/api/v1/agreements/{$contract->id}")->assertOk();
        $this->getJson("/api/v1/sales/documents/{$invoice}")->assertJsonPath('data.contract.id', $contract->id);

        // Nobody closes the door behind themselves by accident.
        Sanctum::actingAs($other);
        $open = $this->contract();
        $this->patchJson("/api/v1/agreements/{$open->id}/details", ['restricted' => true])->assertUnprocessable()->assertJsonValidationErrors('assignee_ids');
        $this->assertFalse($open->refresh()->restricted);
        $this->patchJson("/api/v1/agreements/{$open->id}/details", ['restricted' => true, 'assignee_ids' => [$other->id]])->assertOk();
    }

    public function test_the_customer_still_reads_and_signs_a_restricted_contract_and_the_team_hears_about_it(): void
    {
        $member = $this->staff([Permissions::SALES_VIEW]);
        $contract = $this->contract(['status' => 'sent', 'sent_at' => now(), 'restricted' => true]);
        $contract->assignees()->sync([$member->id]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id, 'portal_permissions' => [PortalPermissions::CONTRACTS]]);
        Sanctum::actingAs($customer);
        $this->getJson("/api/v1/portal/agreements/{$contract->id}")->assertOk()->assertJsonMissingPath('data.assignees')->assertJsonMissingPath('data.restricted');

        $this->app['auth']->forgetGuards();
        $this->postJson("/api/v1/public/agreements/contract/{$contract->id}/{$contract->public_hash}/answer", ['decision' => 'accept', 'name' => 'Jamie', 'agree' => true, 'signature' => $this->signature()])->assertOk();
        $this->assertEqualsCanonicalizing([$this->seller->id, $member->id], CrmNotification::query()->where('kind', 'agreement')->pluck('user_id')->all());
    }

    public function test_milestones_are_ticked_off_and_announced_once_when_due(): void
    {
        $member = $this->staff([Permissions::SALES_VIEW]);
        $contract = $this->contract();
        $contract->assignees()->sync([$member->id]);
        $url = "/api/v1/agreements/{$contract->id}/milestones";
        $today = BusinessDay::today()->toDateString();
        $this->postJson($url, ['name' => ''])->assertUnprocessable();
        $id = $this->postJson($url, ['name' => 'Deposit', 'due_on' => $today, 'amount_cents' => 30000])->assertCreated()->json('data.0.id');
        $this->postJson($url, ['name' => 'Final inspection', 'due_on' => BusinessDay::today()->addDays(9)->toDateString()])->assertCreated()->assertJsonCount(2, 'data');

        $this->artisan('crm:contract-expiry')->assertSuccessful();
        $this->artisan('crm:contract-expiry')->assertSuccessful();
        $told = CrmNotification::query()->where('kind', 'agreement.milestone')->get();
        $this->assertEqualsCanonicalizing([$this->seller->id, $member->id], $told->pluck('user_id')->all());
        $this->assertSame('Milestone due: Deposit', $told[0]->title);

        $this->patchJson("{$url}/{$id}", ['done' => true])->assertOk()->assertJsonPath('data.0.completed_by', $this->seller->name)->assertJsonPath('data.0.amount_cents', 30000);
        $this->patchJson("{$url}/{$id}", ['done' => false, 'name' => 'Deposit paid'])->assertOk()->assertJsonPath('data.0.completed_at', null)->assertJsonPath('data.0.name', 'Deposit paid');
        $this->deleteJson("{$url}/{$id}")->assertUnprocessable();

        Sanctum::actingAs($member);
        $this->getJson($url)->assertOk()->assertJsonCount(2, 'data');
        $this->postJson($url, ['name' => 'X'])->assertForbidden();
        $this->patchJson("{$url}/{$id}", ['done' => true])->assertForbidden();
        $this->deleteJson("{$url}/{$id}", ['confirmation' => 'DELETE'])->assertForbidden();
        Sanctum::actingAs($this->seller);
        // A milestone of another contract isn't reached through this one, and proposals have none.
        $this->patchJson('/api/v1/agreements/'.$this->contract()->id."/milestones/{$id}", ['done' => true])->assertNotFound();
        $this->getJson('/api/v1/agreements/'.$this->contract(['kind' => 'proposal'])->id.'/milestones')->assertNotFound();
        $this->deleteJson("{$url}/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
    }

    public function test_invoices_of_a_contract_add_up_and_can_be_linked_later(): void
    {
        $contract = $this->contract();
        $make = fn (array $values): int => $this->postJson('/api/v1/sales/documents', $values + ['kind' => 'invoice', 'title' => 'Work', 'customer_account_id' => $this->account->id, 'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 40000]]])->assertCreated()->json('data.id');
        $first = $make(['agreement_id' => $contract->id]);
        $second = $make([]);
        $stranger = CustomerAccount::factory()->create();
        $this->postJson('/api/v1/sales/documents', ['kind' => 'invoice', 'title' => 'X', 'customer_account_id' => $stranger->id, 'agreement_id' => $contract->id, 'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 1]]])
            ->assertUnprocessable()->assertJsonValidationErrors('agreement_id');
        $url = "/api/v1/agreements/{$contract->id}/documents";
        // A draft isn't billed yet.
        $this->getJson($url)->assertOk()->assertJsonPath('data.0.id', $first)->assertJsonPath('meta.invoiced_cents', 0)->assertJsonPath('meta.others.0.id', $second);
        $this->postJson("/api/v1/sales/documents/{$first}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $this->postJson("/api/v1/sales/documents/{$first}/payments", ['amount_cents' => 10000, 'paid_on' => BusinessDay::date(), 'method' => 'cash'])->assertCreated();
        $this->getJson($url)->assertJsonPath('meta.invoiced_cents', 40000)->assertJsonPath('meta.paid_cents', 10000)->assertJsonPath('meta.left_cents', 60000);

        $this->putJson("{$url}/{$second}", ['linked' => true])->assertOk()->assertJsonCount(2, 'data')->assertJsonCount(0, 'meta.others');
        $this->putJson('/api/v1/agreements/'.$this->contract()->id."/documents/{$second}", ['linked' => true])->assertConflict();
        $this->putJson("{$url}/{$second}", ['linked' => false])->assertOk()->assertJsonCount(1, 'data');
        $this->assertNull(SalesDocument::query()->find($second)->agreement_id);
        $foreign = $make(['customer_account_id' => $stranger->id]);
        $this->putJson("{$url}/{$foreign}", ['linked' => true])->assertNotFound();

        Sanctum::actingAs($this->staff([Permissions::SALES_VIEW]));
        $this->getJson($url)->assertOk()->assertJsonCount(0, 'meta.others');
        $this->putJson("{$url}/{$second}", ['linked' => true])->assertForbidden();
    }

    public function test_exhibits_go_with_the_text_and_stay_once_it_is_signed(): void
    {
        $contract = $this->contract(['status' => 'sent', 'sent_at' => now(), 'content' => 'Terms']);
        $files = "/api/v1/records/agreement/{$contract->id}/files";
        $public = "/api/v1/public/agreements/contract/{$contract->id}/{$contract->public_hash}";
        $read = $this->getJson($public)->assertOk()->assertJsonCount(0, 'data.exhibits')->json('data.version');
        $plain = $this->attach($contract, ['customer_visible' => true], 'note.pdf');
        $private = $this->attach($contract, ['label' => 'other'], 'internal.pdf');
        $exhibit = $this->attach($contract, ['customer_visible' => true, 'label' => 'exhibit']);
        $this->postJson($files, ['file' => UploadedFile::fake()->create('x.pdf', 5, 'application/pdf'), 'label' => 'nonsense'])->assertUnprocessable();

        // Only shared files that say what they are go with the text. The others stay where they were.
        $shown = $this->getJson($public)->assertOk()->assertJsonCount(1, 'data.exhibits')->assertJsonPath('data.exhibits.0.name', 'exhibit-a.pdf')->assertJsonPath('data.exhibits.0.label', 'exhibit')->json('data.version');
        $this->assertNotSame($read, $shown);
        $this->get("{$public}/files/{$exhibit}")->assertOk()->assertDownload('exhibit-a.pdf');
        $this->get("{$public}/files/{$plain}")->assertNotFound();
        $this->get("{$public}/files/{$private}")->assertNotFound();
        $this->get('/api/v1/public/agreements/contract/'.$contract->id.'/'.str_repeat('a', 32)."/files/{$exhibit}")->assertNotFound();
        $this->assertStringContainsString('exhibit-a.pdf', AgreementPdf::html($contract->refresh(), false));

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id, 'portal_permissions' => [PortalPermissions::CONTRACTS]]));
        $this->get("/api/v1/portal/agreements/{$contract->id}/files/{$exhibit}")->assertOk()->assertDownload('exhibit-a.pdf');
        $this->get("/api/v1/portal/agreements/{$contract->id}/files/{$private}")->assertNotFound();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id, 'portal_permissions' => [PortalPermissions::CONTRACTS]]));
        $this->get("/api/v1/portal/agreements/{$contract->id}/files/{$exhibit}")->assertNotFound();
        Sanctum::actingAs($this->seller);

        // Someone who opened it before the exhibit was added reads it again first.
        $sign = ['decision' => 'accept', 'name' => 'Jamie', 'agree' => true, 'signature' => $this->signature()];
        $this->postJson("{$public}/answer", $sign + ['version' => $read])->assertConflict();
        $this->postJson("{$public}/answer", $sign + ['version' => $shown])->assertOk();
        $this->getJson($files)->assertJsonFragment(['id' => $exhibit, 'locked' => true])->assertJsonFragment(['id' => $plain, 'locked' => false]);
        $this->patchJson("{$files}/{$exhibit}", ['customer_visible' => false])->assertConflict();
        $this->deleteJson("{$files}/{$exhibit}", ['confirmation' => 'DELETE'])->assertConflict();
        $this->deleteJson("{$files}/{$plain}", ['confirmation' => 'DELETE'])->assertNoContent();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        Sanctum::actingAs($admin);
        $this->patchJson("/api/v1/files/{$exhibit}/sharing", ['customer_visible' => false])->assertConflict();
        $this->deleteJson("/api/v1/files/{$exhibit}", ['confirmation' => 'DELETE'])->assertConflict();

        // A warranty given after the work is still possible, and clearing the signature lets go of the exhibit.
        $this->patchJson("{$files}/{$private}", ['customer_visible' => true, 'label' => 'warranty'])->assertOk()->assertJsonPath('data.locked', false);
        $this->postJson("/api/v1/agreements/{$contract->id}/clear-signature", ['revision' => $contract->refresh()->revision, 'confirmation' => 'DELETE'])->assertOk();
        $this->patchJson("{$files}/{$exhibit}", ['label' => null])->assertOk()->assertJsonPath('data.label', null);
        // The label is for contracts and proposals.
        $this->assertSame(0, CustomerFile::query()->where('signed_with', true)->count());
    }

    public function test_a_draft_can_be_read_as_the_customer_will_before_it_is_sent(): void
    {
        $contract = $this->contract();
        $this->getJson("/api/v1/agreements/{$contract->id}/preview")->assertOk()->assertJsonPath('data.content', 'Terms for Harbor LLC')->assertJsonPath('data.can_answer', false)->assertJsonPath('data.status', 'draft');
        $this->assertSame('Terms for {client_company}', $contract->refresh()->content);
        $this->assertStringContainsString('Terms for Harbor LLC', AgreementPdf::html($contract, true));
        // The customer still can't open it.
        $this->getJson("/api/v1/public/agreements/contract/{$contract->id}/{$contract->public_hash}")->assertNotFound();
        Sanctum::actingAs($this->staff([]));
        $this->getJson("/api/v1/agreements/{$contract->id}/preview")->assertForbidden();
    }

    public function test_only_youtube_and_vimeo_videos_stay_in_the_text_and_the_pdf_links_to_them(): void
    {
        $html = '<p>Watch</p><iframe src="https://www.youtube.com/embed/abcdefghijk" onload="alert(1)" srcdoc="<script>1</script>"></iframe>'
            .'<iframe src="https://evil.example/embed/1"></iframe><iframe src="http://www.youtube.com/embed/abcdefghijk"></iframe><iframe src="javascript:alert(1)"></iframe><iframe src="https://player.vimeo.com/video/123"></iframe>';
        $content = $this->postJson('/api/v1/agreements', ['kind' => 'contract', 'title' => 'Roof', 'content' => $html, 'content_format' => 'html', 'customer_account_id' => $this->account->id])->assertCreated()->json('data.content');
        $this->assertSame(2, substr_count($content, '<iframe'));
        $this->assertSame(2, substr_count($content, 'sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"'));
        foreach (['evil', 'onload', 'srcdoc', 'javascript', 'http://'] as $bad) {
            $this->assertStringNotContainsString($bad, $content);
        }
        $pdf = AgreementPdf::html(Agreement::query()->latest('id')->first(), true);
        $this->assertStringNotContainsString('<iframe', $pdf);
        $this->assertStringContainsString('https://www.youtube.com/watch?v=abcdefghijk', $pdf);
        $this->assertStringContainsString('https://vimeo.com/123', $pdf);
    }
}
