<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\LedgerEntry;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\User;
use App\Notifications\CustomerDocumentMail;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use App\Support\SalesPdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Estimates, invoices and payments the way the legacy CRM's pages worked. */
class SalesWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private User $seller;

    private CustomerAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seller = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $this->account = CustomerAccount::factory()->create(['name' => 'Harbor LLC']);
        Sanctum::actingAs($this->seller);
    }

    private function body(array $values = []): array
    {
        return $values + ['title' => 'Roof', 'kind' => 'estimate', 'customer_account_id' => $this->account->id,
            'items' => [['description' => 'Shingles', 'quantity' => 2, 'unit_cents' => 5000]]];
    }

    private function make(array $values = [], bool $publish = true): SalesDocument
    {
        $id = $this->postJson('/api/v1/sales/documents', $this->body($values))->assertCreated()->json('data.id');
        if ($publish) {
            $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        }

        return SalesDocument::findOrFail($id);
    }

    private function day(int $days): string
    {
        return BusinessDay::today()->addDays($days)->toDateString();
    }

    private function signature(): string
    {
        $image = imagecreatetruecolor(300, 120);
        imagefill($image, 0, 0, imagecolorallocate($image, 255, 255, 255));
        for ($i = 0; $i < 40; $i++) {
            imageline($image, $i * 7, ($i * 37) % 120, $i * 7 + 9, ($i * 53) % 120, imagecolorallocate($image, 10, 10, 90));
        }
        ob_start();
        imagepng($image);

        return 'data:image/png;base64,'.base64_encode((string) ob_get_clean());
    }

    public function test_lines_keep_details_units_and_optional_items_out_of_the_total(): void
    {
        $id = $this->postJson('/api/v1/sales/documents', $this->body(['tax_basis_points' => 1000, 'items' => [
            ['description' => 'Shingles', 'details' => "Architectural\nBlack", 'unit' => 'sq ft', 'quantity' => 2, 'unit_cents' => 5000],
            ['description' => 'Gutters', 'quantity' => 1, 'unit_cents' => 3000, 'optional' => true, 'selected' => false],
            ['description' => 'Skylight', 'quantity' => 1, 'unit_cents' => 1000, 'optional' => true, 'selected' => true],
        ]]))->assertCreated()->assertJsonPath('data.subtotal_cents', 11000)->assertJsonPath('data.total_cents', 12100)->json('data.id');
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.items.0.details', "Architectural\nBlack")->assertJsonPath('data.items.0.unit', 'sq ft')
            ->assertJsonPath('data.items.1.selected', false)->assertJsonMissingPath('data.items.0.optional');
        $html = SalesPdf::html(SalesDocument::with('customerAccount')->findOrFail($id));
        $this->assertStringContainsString('Architectural<br />', $html);
        $this->assertStringContainsString('Optional, not in the total', $html);
        $this->assertStringContainsString('2 sq ft', $html);
    }

    public function test_the_extra_fields_save_and_the_private_ones_stay_private(): void
    {
        $project = Project::factory()->create(['customer_account_id' => $this->account->id]);
        $foreign = Project::factory()->create();
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id]);
        $this->postJson('/api/v1/sales/documents', $this->body(['project_id' => $foreign->id]))->assertUnprocessable()->assertJsonValidationErrors('project_id');
        $this->postJson('/api/v1/sales/documents', $this->body(['sale_agent_id' => $customer->id]))->assertUnprocessable()->assertJsonValidationErrors('sale_agent_id');
        $document = $this->make(['project_id' => $project->id, 'sale_agent_id' => $this->seller->id, 'reference' => 'PO-77', 'admin_note' => 'Thin margin', 'terms' => 'Net 30', 'shipping_address' => '1 Dock Rd']);
        $this->getJson("/api/v1/sales/documents/{$document->id}")->assertJsonPath('data.project.id', $project->id)->assertJsonPath('data.sale_agent.id', $this->seller->id)->assertJsonPath('data.admin_note', 'Thin margin');
        $this->getJson("/api/v1/public/documents/estimate/{$document->id}/{$document->public_hash}")->assertOk()->assertJsonPath('data.terms', 'Net 30')->assertJsonPath('data.reference', 'PO-77')
            ->assertJsonMissingPath('data.admin_note')->assertJsonMissingPath('data.sale_agent')->assertJsonMissingPath('data.project');
        $this->assertStringNotContainsString('Thin margin', SalesPdf::html($document->load('customerAccount')));
        // A screen that doesn't know a field leaves it alone.
        $this->patchJson("/api/v1/sales/documents/{$document->id}", $this->body(['revision' => 2]))->assertOk();
        $this->assertSame('Thin margin', $document->refresh()->admin_note);
        $this->patchJson("/api/v1/sales/documents/{$document->id}/details", ['admin_note' => 'Better now', 'project_id' => null])->assertOk();
        $this->assertNull($document->refresh()->project_id);
    }

    public function test_a_sent_invoice_can_change_but_never_below_what_was_paid_and_the_books_follow(): void
    {
        $invoice = $this->make(['kind' => 'invoice']);
        $this->postJson("/api/v1/sales/documents/{$invoice->id}/payments", ['amount_cents' => 6000, 'paid_on' => BusinessDay::date(), 'method' => 'cash'])->assertCreated();
        $url = "/api/v1/sales/documents/{$invoice->id}";
        $lines = fn (int $cents): array => ['items' => [['description' => 'Shingles', 'quantity' => 1, 'unit_cents' => $cents]]];
        $this->patchJson($url, $lines(5999) + $this->body(['revision' => 2]))->assertUnprocessable()->assertJsonValidationErrors('items');
        $this->patchJson($url, ['customer_account_id' => CustomerAccount::factory()->create()->id] + $this->body(['revision' => 2]))->assertConflict();
        $this->patchJson($url, $lines(20000) + $this->body(['revision' => 2]))->assertOk()->assertJsonPath('data.balance_cents', 14000);
        $entry = LedgerEntry::query()->where('source_type', 'invoice')->where('source_id', $invoice->id)->sole();
        $this->assertSame(20000, (int) $entry->lines()->sum('debit_cents'));
    }

    public function test_changing_when_a_sent_invoice_repeats_never_plans_a_date_in_the_past(): void
    {
        $invoice = $this->make(['kind' => 'invoice', 'issue_date' => BusinessDay::today()->subMonths(5)->toDateString()]);
        $this->patchJson("/api/v1/sales/documents/{$invoice->id}", $this->body(['revision' => 2, 'issue_date' => $invoice->issue_date->toDateString(), 'recurrence' => 'monthly']))->assertOk();
        $this->assertTrue($invoice->refresh()->next_recurs_on->gt(BusinessDay::today()));
        $this->patchJson("/api/v1/sales/documents/{$invoice->id}", $this->body(['revision' => 3, 'issue_date' => $invoice->issue_date->toDateString()]))->assertOk();
        $this->assertNull($invoice->refresh()->next_recurs_on);
    }

    public function test_the_customer_signs_an_estimate_once_and_only_the_version_they_read(): void
    {
        $agent = User::factory()->create(['role' => UserRole::Staff]);
        $estimate = $this->make(['sale_agent_id' => $agent->id, 'due_date' => $this->day(5)]);
        $public = "/api/v1/public/documents/estimate/{$estimate->id}/{$estimate->public_hash}";
        $this->getJson($public)->assertJsonPath('data.can_answer', true)->assertJsonPath('data.answer', null);
        $answer = ['decision' => 'accept', 'name' => 'Hana Harbor', 'signature' => $this->signature(), 'agree' => true];
        $this->postJson("{$public}/answer", ['signature' => 'data:image/png;base64,AAAA', 'revision' => 2] + $answer)->assertUnprocessable();
        $this->postJson("{$public}/answer", $answer + ['revision' => 1])->assertConflict();
        $this->postJson('/api/v1/public/documents/estimate/'.$estimate->id.'/'.str_repeat('a', 32).'/answer', $answer + ['revision' => 2])->assertNotFound();
        $this->postJson("{$public}/answer", $answer + ['revision' => 2])->assertOk()->assertJsonPath('data.answer', 'accepted')->assertJsonPath('data.signed.name', 'Hana Harbor')->assertJsonMissingPath('data.signed.ip');
        $this->postJson("{$public}/answer", ['decision' => 'decline', 'revision' => 3])->assertConflict();
        $this->assertEqualsCanonicalizing([$this->seller->id, $agent->id], CrmNotification::query()->where('kind', 'sales.answered')->pluck('user_id')->all());
        $this->assertStringContainsString('Hana Harbor', SalesPdf::html($estimate->refresh()->load('customerAccount')));

        // Signed: no changes until an administrator clears it, and the history keeps the signature's facts.
        $url = "/api/v1/sales/documents/{$estimate->id}";
        $this->patchJson($url, $this->body(['revision' => 3]))->assertConflict();
        $this->postJson("{$url}/answer", ['revision' => 3, 'answer' => null, 'confirmation' => 'DELETE'])->assertForbidden();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->postJson("{$url}/answer", ['revision' => 3, 'answer' => null])->assertUnprocessable();
        $this->postJson("{$url}/answer", ['revision' => 3, 'answer' => null, 'confirmation' => 'DELETE'])->assertOk()->assertJsonPath('data.answer', null);
        $this->assertDatabaseHas('record_activities', ['record_id' => $estimate->id, 'action' => 'signature.cleared']);
        $this->patchJson($url, $this->body(['revision' => 4]))->assertOk();
    }

    public function test_expired_and_foreign_estimates_cant_be_answered(): void
    {
        $estimate = $this->make(['issue_date' => $this->day(-10), 'due_date' => $this->day(-1)]);
        $public = "/api/v1/public/documents/estimate/{$estimate->id}/{$estimate->public_hash}/answer";
        $this->postJson($public, ['decision' => 'decline', 'revision' => 2])->assertConflict();
        $open = $this->make();
        $stranger = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory(), 'portal_permissions' => PortalPermissions::keys()]);
        Sanctum::actingAs($stranger);
        $this->postJson("/api/v1/portal/documents/{$open->id}/answer", ['decision' => 'decline', 'revision' => 2])->assertNotFound();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id, 'portal_permissions' => PortalPermissions::keys()]));
        $this->postJson("/api/v1/portal/documents/{$open->id}/answer", ['decision' => 'decline', 'revision' => 2])->assertOk()->assertJsonPath('data.answer', 'declined');
        // Changed after a "no": the customer can answer again. A declined one can't become an invoice.
        Sanctum::actingAs($this->seller);
        $this->postJson("/api/v1/sales/documents/{$open->id}/convert")->assertConflict();
        $this->patchJson("/api/v1/sales/documents/{$open->id}", $this->body(['revision' => 3]))->assertOk()->assertJsonPath('data.answer', null);
    }

    public function test_staff_mark_answers_and_the_list_counts_and_filters_them(): void
    {
        $sent = $this->make(['title' => 'Sent', 'due_date' => $this->day(3)]);
        $this->make(['title' => 'Late', 'issue_date' => $this->day(-9), 'due_date' => $this->day(-2)]);
        $yes = $this->make(['title' => 'Yes']);
        $made = $this->make(['title' => 'Made']);
        $this->make(['title' => 'Draft'], publish: false);
        $this->postJson("/api/v1/sales/documents/{$yes->id}/answer", ['revision' => 2, 'answer' => 'accepted'])->assertOk()->assertJsonPath('data.answer', 'accepted');
        $this->postJson("/api/v1/sales/documents/{$made->id}/convert")->assertCreated();
        $this->postJson("/api/v1/sales/documents/{$made->id}/answer", ['revision' => 2, 'answer' => 'declined'])->assertConflict();
        $counts = collect($this->getJson('/api/v1/sales/summary?kind=estimate')->assertOk()->json('data.states'))->pluck('count', 'state')->all();
        $this->assertSame(['draft' => 1, 'sent' => 1, 'expired' => 1, 'declined' => 0, 'accepted' => 2], $counts);
        $titles = fn (string $query): array => $this->getJson('/api/v1/sales/documents?kind=estimate&'.$query)->assertOk()->json('data.*.title');
        $this->assertSame(['Sent'], $titles('state=sent'));
        $this->assertSame(['Late'], $titles('state=expired'));
        $this->assertSame(['Made'], $titles('state=invoiced'));
        $this->assertSame(['Draft', 'Late', 'Made', 'Sent', 'Yes'], $titles('sort=title&direction=asc'));
        $this->assertSame([$sent->id], $this->getJson('/api/v1/sales/documents?kind=estimate&due_from='.$this->day(1))->json('data.*.id'));
        $csv = $this->get('/api/v1/sales/documents/export?kind=estimate&state=accepted')->assertOk()->getContent();
        $this->assertStringContainsString('Yes', $csv);
        $this->assertStringNotContainsString('Late', $csv);
    }

    public function test_invoice_totals_payments_list_and_receipts(): void
    {
        $late = $this->make(['kind' => 'invoice', 'issue_date' => $this->day(-20), 'due_date' => $this->day(-5)]);
        $part = $this->make(['kind' => 'invoice', 'due_date' => $this->day(5)]);
        $payment = $this->postJson("/api/v1/sales/documents/{$part->id}/payments", ['amount_cents' => 4000, 'paid_on' => BusinessDay::date(), 'method' => 'check', 'reference' => 'CHK 9'])->assertCreated()->json('data.id');
        $this->getJson('/api/v1/sales/summary?kind=invoice')->assertJsonPath('data.money.outstanding_cents', 16000)->assertJsonPath('data.money.past_due_cents', 10000)->assertJsonPath('data.money.paid_cents', 4000);
        $this->assertSame([$late->id], $this->getJson('/api/v1/sales/documents?kind=invoice&state=overdue')->json('data.*.id'));
        $this->getJson('/api/v1/sales/payments?q=Harbor&method=check')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.invoice.id', $part->id)->assertJsonPath('meta.amount_cents', 4000);
        $this->getJson('/api/v1/sales/payments?method=cash')->assertJsonCount(0, 'data');
        $this->assertStringContainsString('CHK 9', $this->get('/api/v1/sales/payments/export')->assertOk()->getContent());
        $this->assertStringStartsWith('%PDF', $this->get("/api/v1/sales/payments/{$payment}/pdf")->assertOk()->getContent());
    }

    public function test_a_copy_is_a_fresh_draft_of_its_own(): void
    {
        $from = $this->make(['kind' => 'invoice', 'reference' => 'PO-1', 'issue_date' => $this->day(-30), 'due_date' => $this->day(-15)]);
        $id = $this->postJson("/api/v1/sales/documents/{$from->id}/copy")->assertCreated()->json('data.id');
        $copy = SalesDocument::findOrFail($id);
        $this->assertSame(['draft', null, 'PO-1', 0, $this->day(0), $this->day(15)], [$copy->status, $copy->source_document_id, $copy->reference, (int) $copy->paid_cents, $copy->issue_date->toDateString(), $copy->due_date->toDateString()]);
        $this->assertNotSame($from->number, $copy->number);
    }

    public function test_the_email_goes_to_chosen_contacts_with_a_message_copies_and_the_pdf(): void
    {
        Notification::fake();
        $contacts = User::factory()->count(2)->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id, 'portal_permissions' => PortalPermissions::keys()]);
        $stranger = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()]);
        $invoice = $this->make(['kind' => 'invoice', 'due_date' => $this->day(-1), 'issue_date' => $this->day(-9)]);
        $this->postJson("/api/v1/sales/documents/{$invoice->id}/send", ['contact_ids' => [$contacts[1]->id, $stranger->id], 'cc' => ['boss@example.test'], 'message' => 'Thank you <b>all</b>', 'attach_pdf' => true])->assertOk()->assertJsonPath('data.sent', 1);
        Notification::assertNotSentTo([$contacts[0], $stranger], CustomerDocumentMail::class);
        Notification::assertSentTo($contacts[1], CustomerDocumentMail::class, function (CustomerDocumentMail $mail) use ($contacts): bool {
            $message = $mail->toMail($contacts[1]);

            return $message->cc !== [] && count($message->rawAttachments) === 1 && str_contains((string) $message->render(), 'Thank you &lt;b&gt;all');
        });
        $this->postJson("/api/v1/sales/documents/{$invoice->id}/send", ['overdue' => true])->assertOk()->assertJsonPath('data.sent', 2);
        $this->postJson('/api/v1/sales/documents/'.$this->make()->id.'/send', ['overdue' => true])->assertConflict();
    }

    public function test_usual_texts_and_options_for_the_form(): void
    {
        $body = ['defaults' => ['invoice' => ['notes' => 'Thanks', 'terms' => 'Net 15']]];
        $this->putJson('/api/v1/sales/settings/defaults', $body)->assertForbidden();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->putJson('/api/v1/sales/settings/defaults', $body)->assertOk()->assertJsonPath('data.defaults.invoice.terms', 'Net 15');
        $this->getJson('/api/v1/sales/options?customer='.$this->account->id)->assertOk()->assertJsonPath('data.defaults.invoice.notes', 'Thanks')->assertJsonPath('data.contacts', []);
        // An estimate that becomes an invoice takes the invoice terms.
        $estimate = $this->make(['terms' => 'Estimate terms']);
        $id = $this->postJson("/api/v1/sales/documents/{$estimate->id}/convert")->json('data.id');
        $this->assertSame('Net 15', SalesDocument::findOrFail($id)->terms);
    }

    public function test_tasks_notes_reminders_and_projects_hang_on_a_document(): void
    {
        $this->seller->forceFill(['permissions' => [Permissions::SALES_MANAGE, Permissions::PROJECTS_MANAGE]])->save();
        $estimate = $this->make();
        $about = ['subject_type' => 'sales_document', 'subject_id' => $estimate->id];
        $this->postJson('/api/v1/record-notes', $about + ['body' => 'Asked for a discount'])->assertCreated();
        $this->getJson('/api/v1/record-notes?'.http_build_query($about))->assertJsonPath('data.0.body', 'Asked for a discount');
        $this->postJson('/api/v1/reminders', $about + ['note' => 'Call back', 'remind_at' => now()->addDay()->toISOString()])->assertCreated();
        $this->getJson('/api/v1/reminders?'.http_build_query($about))->assertJsonPath('data.0.subject.name', 'Roof')->assertJsonPath('data.0.subject.url', "/admin/sales/{$estimate->id}");
        $task = ['name' => 'Measure the roof', 'status' => 'not_started', 'client_visible' => false, 'sales_document_id' => $estimate->id];
        $this->postJson('/api/v1/tasks', $task)->assertCreated();
        $this->getJson("/api/v1/sales/documents/{$estimate->id}/tasks")->assertJsonPath('data.0.name', 'Measure the roof');

        $project = ['name' => 'Roof', 'summary' => 'New roof', 'status' => 'planning', 'client_visible' => false, 'sales_document_id' => $estimate->id];
        $this->postJson('/api/v1/projects', $project + ['customer_account_id' => CustomerAccount::factory()->create()->id])->assertUnprocessable();
        $id = $this->postJson('/api/v1/projects', $project + ['customer_account_id' => $this->account->id])->assertCreated()->json('data.id');
        $this->assertSame($id, $estimate->fresh()->project_id);

        // Without the sales permission, neither the document nor what hangs on it shows.
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]));
        $this->postJson('/api/v1/tasks', $task)->assertNotFound();
        $this->getJson("/api/v1/sales/documents/{$estimate->id}/tasks")->assertForbidden();
        $this->getJson('/api/v1/record-notes?'.http_build_query($about))->assertNotFound();
    }

    public function test_staff_who_only_see_sales_can_read_but_not_change(): void
    {
        $estimate = $this->make();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]));
        $this->getJson('/api/v1/sales/summary?kind=invoice')->assertOk();
        $this->getJson('/api/v1/sales/payments')->assertOk();
        $this->getJson('/api/v1/sales/options')->assertForbidden();
        $this->postJson("/api/v1/sales/documents/{$estimate->id}/copy")->assertForbidden();
        $this->postJson("/api/v1/sales/documents/{$estimate->id}/answer", ['revision' => 2, 'answer' => 'accepted'])->assertForbidden();
        $this->patchJson("/api/v1/sales/documents/{$estimate->id}/details", ['admin_note' => 'x'])->assertForbidden();
    }
}
