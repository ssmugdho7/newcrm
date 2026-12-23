<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Models\User;
use App\Notifications\AgreementMail;
use App\Support\AgreementPdf;
use App\Support\BusinessDay;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Proposals as in the legacy CRM: priced lines, who they are for and assigned to, states, board, file, and becoming an estimate or invoice. */
class ProposalWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private CustomerAccount $account;

    private User $seller;

    protected function setUp(): void
    {
        parent::setUp();
        $this->account = CustomerAccount::factory()->create(['name' => 'Harbor LLC', 'phone' => '305-555-0100', 'billing_address' => "1 Bay Rd\nTampa, FL 33602"]);
        $this->seller = User::factory()->create(['name' => 'Sam Seller', 'role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        Sanctum::actingAs($this->seller);
    }

    private function payload(array $values = []): array
    {
        return $values + [
            'kind' => 'proposal', 'title' => 'Kitchen', 'customer_account_id' => $this->account->id, 'content_format' => 'html', 'content' => '<p>Hello</p><p>{proposal_items}</p>',
            'items' => [
                ['description' => 'Cabinets <b>', 'details' => "Oak\nSoft close", 'unit' => 'set', 'quantity' => 2, 'unit_cents' => 100000, 'taxes' => [['name' => 'County', 'rate_milli' => 7000]]],
                ['description' => 'Island', 'quantity' => 1, 'unit_cents' => 50000, 'optional' => true, 'selected' => false],
            ],
            'discount_percent_bp' => 1000, 'adjustment_cents' => -100,
        ];
    }

    private function proposal(array $values = []): Agreement
    {
        $agreement = new Agreement;
        $agreement->forceFill($values + ['kind' => 'proposal', 'created_by' => $this->seller->id, 'title' => 'Roof', 'content' => 'Text', 'status' => 'draft', 'customer_account_id' => $this->account->id, 'value_cents' => 10000, 'proposal_date' => '2026-12-01'])->save();

        return $agreement;
    }

    public function test_lines_are_totalled_here_and_shown_in_the_text(): void
    {
        $data = $this->postJson('/api/v1/agreements', $this->payload(['value_cents' => 5]))->assertCreated()
            // 2,000.00 less 10%, 7% tax on 1,800.00, less 1.00. The optional line is left out.
            ->assertJsonPath('data.subtotal_cents', 200000)->assertJsonPath('data.discount_cents', 20000)->assertJsonPath('data.tax_cents', 12600)->assertJsonPath('data.value_cents', 192500)
            ->assertJsonPath('data.items_below', false)->assertJsonPath('data.proposal_date', BusinessDay::date())->json('data');

        $this->postJson("/api/v1/agreements/{$data['id']}/transition", ['revision' => 1, 'action' => 'send'])->assertOk()->assertJsonPath('data.source', '<p>Hello</p><p>{proposal_items}</p>');
        $sent = Agreement::findOrFail($data['id']);
        $this->assertStringContainsString('<p>Hello</p><table class="proposal-items">', $sent->content);
        $this->assertStringContainsString('Cabinets &lt;b&gt;', $sent->content);
        $this->assertStringContainsString('Oak<br>Soft close', $sent->content);
        $this->assertStringContainsString('Optional, not in the total', $sent->content);
        $this->assertStringContainsString('<th>Total</th><td>$1,925.00</td>', $sent->content);

        // Changing the lines of a sent one changes what the customer reads, and what a signature would be for.
        $before = $sent->version();
        $this->patchJson("/api/v1/agreements/{$sent->id}", ['revision' => 2] + $this->payload(['items' => [['description' => 'Cabinets', 'quantity' => 1, 'unit_cents' => 100000]], 'discount_percent_bp' => null, 'adjustment_cents' => 0]))
            ->assertOk()->assertJsonPath('data.value_cents', 100000);
        $this->assertStringContainsString('$1,000.00', $sent->refresh()->content);
        $this->assertNotSame($before, $sent->version());

        // A screen that doesn't know about lines keeps them, and the total stays theirs.
        $this->patchJson("/api/v1/agreements/{$sent->id}", ['revision' => 3, 'title' => 'Kitchen', 'customer_account_id' => $this->account->id, 'content' => 'No table', 'value_cents' => 7])
            ->assertOk()->assertJsonPath('data.value_cents', 100000)->assertJsonPath('data.items_below', true)->assertJsonCount(1, 'data.items');
        $this->assertStringContainsString('proposal-items', AgreementPdf::html($sent->refresh(), true));
        // Without lines the total is typed by hand.
        $this->patchJson("/api/v1/agreements/{$sent->id}", ['revision' => 4, 'title' => 'Kitchen', 'customer_account_id' => $this->account->id, 'content' => 'No table', 'items' => [], 'value_cents' => 700])
            ->assertOk()->assertJsonPath('data.value_cents', 700)->assertJsonPath('data.items', null)->assertJsonPath('data.subtotal_cents', 0);
    }

    public function test_the_lines_and_people_are_checked(): void
    {
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id]);
        $this->postJson('/api/v1/agreements', $this->payload(['assigned_to' => $customer->id]))->assertUnprocessable()->assertJsonValidationErrors('assigned_to');
        $this->postJson('/api/v1/agreements', $this->payload(['discount_percent_bp' => null, 'discount_cents' => 900000]))->assertUnprocessable()->assertJsonValidationErrors('discount_cents');
        $this->postJson('/api/v1/agreements', $this->payload(['items' => [['description' => 'X', 'quantity' => 0, 'unit_cents' => 1]]]))->assertUnprocessable()->assertJsonValidationErrors('items.0.quantity');
        $this->postJson('/api/v1/agreements', $this->payload(['proposal_date' => '2026-12-10', 'valid_until' => '2026-12-09']))->assertUnprocessable()->assertJsonValidationErrors('valid_until');
        // Contracts have no lines: their value is the one typed.
        $this->postJson('/api/v1/agreements', $this->payload(['kind' => 'contract', 'value_cents' => 900, 'assigned_to' => $this->seller->id]))->assertCreated()->assertJsonPath('data.value_cents', 900)->assertJsonPath('data.items', null);
    }

    public function test_the_text_uses_who_it_is_written_to_and_who_wrote_it(): void
    {
        $text = '{proposal_proposal_to}|{proposal_city}|{proposal_phone}|{proposal_assigned}|{proposal_total}|{proposal_date}';
        $own = $this->proposal(['content' => $text, 'assigned_to' => $this->seller->id]);
        $this->postJson("/api/v1/agreements/{$own->id}/transition", ['revision' => 1, 'action' => 'send'])->assertOk()->assertJsonPath('data.content', 'Harbor LLC|Tampa|305-555-0100|Sam Seller|$100.00|12/01/2026');
        $other = $this->proposal(['content' => $text, 'to_name' => 'Ana Bay', 'to_address' => "9 Oak St\nMiami, FL 33101", 'to_phone' => '1']);
        $this->postJson("/api/v1/agreements/{$other->id}/transition", ['revision' => 1, 'action' => 'send'])->assertOk()->assertJsonPath('data.content', 'Ana Bay|Miami|1||$100.00|12/01/2026');
        $this->getJson("/api/v1/contracts/options?kind=proposal&customer={$this->account->id}")->assertOk()->assertJsonPath('data.recipient.name', 'Harbor LLC')->assertJsonPath('data.recipient.phone', '305-555-0100')
            ->assertJsonFragment(['name' => 'Sam Seller']);
        $this->postJson('/api/v1/contracts/live-fields', ['kind' => 'proposal', 'customer_account_id' => $this->account->id, 'value_cents' => 30000, 'item_count' => 2, 'subtotal_cents' => 25000])
            ->assertOk()->assertJsonPath('data.proposal_items.value', '2 items, $300.00')->assertJsonPath('data.proposal_subtotal.value', '$250.00');
    }

    public function test_a_proposal_moves_between_states_like_on_the_old_board(): void
    {
        $proposal = $this->proposal(['content' => 'For {client_company}']);
        $move = fn (string $state) => $this->postJson("/api/v1/proposals/{$proposal->id}/state", ['revision' => $proposal->refresh()->revision, 'state' => $state]);
        $move('open')->assertOk()->assertJsonPath('data.status', 'sent')->assertJsonPath('data.stage', 'open');
        $this->assertSame('For Harbor LLC', $proposal->refresh()->content);
        $this->assertNotNull($proposal->sent_at);
        $move('revised')->assertOk()->assertJsonPath('data.stage', 'revised');
        $move('accepted')->assertOk()->assertJsonPath('data.status', 'accepted')->assertJsonPath('data.stage', null);
        $this->assertSame($this->seller->id, $proposal->refresh()->marked_signed_by);
        $move('declined')->assertOk()->assertJsonPath('data.status', 'declined');
        $move('sent')->assertOk()->assertJsonPath('data.status', 'sent')->assertJsonPath('data.stage', null);
        $this->assertNull($proposal->refresh()->declined_at);
        $move('draft')->assertOk()->assertJsonPath('data.status', 'draft');
        $this->assertSame('For {client_company}', $proposal->refresh()->content);
        $this->postJson("/api/v1/proposals/{$proposal->id}/state", ['revision' => 1, 'state' => 'sent'])->assertConflict();

        $signed = $this->proposal(['status' => 'accepted', 'accepted_at' => now(), 'signer_name' => 'Hana', 'signature' => 'data:image/png;base64,AAAA']);
        $this->postJson("/api/v1/proposals/{$signed->id}/state", ['revision' => 1, 'state' => 'draft'])->assertConflict();
        $contract = $this->proposal(['kind' => 'contract']);
        $this->postJson("/api/v1/proposals/{$contract->id}/state", ['revision' => 1, 'state' => 'sent'])->assertNotFound();
    }

    public function test_the_list_the_counters_the_board_and_the_file_agree(): void
    {
        $lead = Lead::factory()->create(['name' => 'Leo Lead']);
        $draft = $this->proposal(['title' => 'Deck', 'customer_account_id' => null, 'lead_id' => $lead->id]);
        $open = $this->proposal(['title' => 'Pool', 'status' => 'sent', 'stage' => 'open', 'assigned_to' => $this->seller->id, 'value_cents' => 2500, 'proposal_date' => '2025-05-05']);
        $late = $this->proposal(['title' => '=Patio', 'status' => 'sent', 'valid_until' => BusinessDay::today()->subDay()]);
        $this->proposal(['kind' => 'contract']);
        RecordTag::replace('proposal', $open->id, ['VIP']);

        $ids = fn (string $query): array => array_column($this->getJson('/api/v1/proposals?'.$query)->assertOk()->json('data'), 'id');
        $this->assertSame([$late->id, $open->id, $draft->id], $ids(''));
        $this->assertSame([$open->id], $ids('state=open'));
        $this->assertSame([$late->id], $ids('state=expired'));
        $this->assertSame([$open->id], $ids('state=waiting'));
        $this->assertSame([$open->id], $ids('assigned='.$this->seller->id));
        $this->assertSame([$late->id, $draft->id], $ids('assigned=0'));
        $this->assertSame([$open->id], $ids('year=2025'));
        $this->assertSame([$open->id], $ids('tag=VIP'));
        $this->assertSame([$draft->id], $ids('q=Leo'));
        $this->assertSame([$open->id, $late->id, $draft->id], $ids('sort=value&direction=asc'));
        $this->getJson('/api/v1/proposals?state=open')->assertJsonPath('data.0.tags', ['VIP'])->assertJsonPath('data.0.assigned_to.name', 'Sam Seller');

        $summary = $this->getJson('/api/v1/proposals/summary')->assertOk()->assertJsonPath('data.total', 3)->assertJsonPath('data.years', [2026, 2025])->json('data.states');
        $this->assertSame(['draft' => 1, 'sent' => 1, 'open' => 1, 'revised' => 0, 'declined' => 0, 'accepted' => 0, 'expired' => 1], array_column($summary, 'count', 'state'));
        $board = $this->getJson('/api/v1/proposals/board?q=Pool')->assertOk()->json('data');
        $this->assertSame([0, 0, 1, 0, 0, 0], array_column($board, 'count'));
        $this->assertSame($open->id, $board[2]['proposals'][0]['id']);

        $file = $this->get('/api/v1/proposals/export')->assertOk()->getContent();
        $this->assertStringContainsString("'=Patio", $file);
        $this->assertStringContainsString('VIP', $file);
        $this->assertStringContainsString('expired', $file);
    }

    public function test_it_becomes_a_draft_estimate_or_invoice_once(): void
    {
        $id = $this->postJson('/api/v1/agreements', $this->payload(['assigned_to' => $this->seller->id]))->assertCreated()->json('data.id');
        RecordTag::replace('proposal', $id, ['Kitchen']);
        $made = $this->postJson("/api/v1/proposals/{$id}/convert", ['to' => 'estimate'])->assertCreated()->assertJsonPath('data.kind', 'estimate')->assertJsonPath('data.status', 'draft')->assertJsonPath('data.total_cents', 192500)->json('data.id');
        $document = SalesDocument::findOrFail($made);
        $this->assertSame([$this->seller->id, $id, 'PRO-'.str_pad((string) $id, 6, '0', STR_PAD_LEFT)], [$document->sale_agent_id, $document->proposal_id, $document->reference]);
        $this->assertSame(['Kitchen'], RecordTag::of('estimate', $made));
        $this->assertCount(2, $document->items);
        $this->getJson("/api/v1/agreements/{$id}")->assertJsonPath('data.status', 'accepted')->assertJsonPath('data.document.id', $made)->assertJsonPath('data.marked_signed_by', 'Sam Seller');
        $this->getJson("/api/v1/sales/documents/{$made}")->assertJsonPath('data.proposal.id', $id);
        $this->postJson("/api/v1/proposals/{$id}/convert", ['to' => 'invoice'])->assertConflict();

        // Without lines the whole proposal is one line.
        $plain = $this->proposal(['title' => 'Paint', 'value_cents' => 4200]);
        $this->postJson("/api/v1/proposals/{$plain->id}/convert", ['to' => 'invoice'])->assertCreated()->assertJsonPath('data.total_cents', 4200);
        $this->assertSame('Paint', SalesDocument::query()->latest('id')->first()->items[0]['description']);

        // A lead has to be a customer first; then the documents go to that customer.
        $lead = Lead::factory()->create();
        $forLead = $this->proposal(['customer_account_id' => null, 'lead_id' => $lead->id]);
        $this->postJson("/api/v1/proposals/{$forLead->id}/convert", ['to' => 'invoice'])->assertConflict();
        $customer = CustomerAccount::factory()->create();
        $customer->forceFill(['source_lead_id' => $lead->id])->save();
        $this->postJson("/api/v1/proposals/{$forLead->id}/convert", ['to' => 'invoice'])->assertCreated();
        $this->assertSame([$customer->id, null], [SalesDocument::query()->latest('id')->first()->customer_account_id, $forLead->refresh()->lead_id]);
        $this->postJson("/api/v1/proposals/{$this->proposal(['status' => 'declined'])->id}/convert", ['to' => 'invoice'])->assertConflict();
    }

    public function test_the_email_goes_to_the_address_on_the_proposal_and_comments_can_be_turned_off(): void
    {
        Notification::fake();
        $lead = Lead::factory()->create(['email' => 'lead@example.test']);
        $proposal = $this->proposal(['customer_account_id' => null, 'lead_id' => $lead->id, 'to_email' => 'office@example.test', 'to_name' => 'Office']);
        $this->postJson("/api/v1/agreements/{$proposal->id}/transition", ['revision' => 1, 'action' => 'send', 'notify' => true])->assertOk();
        Notification::assertSentOnDemand(AgreementMail::class, fn ($mail, array $channels, AnonymousNotifiable $to): bool => $to->routes['mail'] === ['office@example.test' => 'Office']);

        $manager = User::factory()->create(['role' => UserRole::Staff]);
        $this->patchJson("/api/v1/agreements/{$proposal->id}/details", ['assigned_to' => $manager->id])->assertOk();
        $url = '/api/v1/public/agreements'.$proposal->refresh()->publicPath().'/comments';
        $this->postJson($url, ['body' => 'Can we start in May?'])->assertCreated();
        $this->assertTrue(CrmNotification::query()->where('user_id', $manager->id)->where('kind', 'agreement.comment')->exists());
        $this->patchJson("/api/v1/agreements/{$proposal->id}/details", ['allow_comments' => false])->assertOk();
        $this->postJson($url, ['body' => 'Hello?'])->assertConflict();
        $this->getJson('/api/v1/public/agreements'.$proposal->publicPath())->assertJsonPath('data.allow_comments', false)->assertJsonMissingPath('data.stage')->assertJsonMissingPath('data.assigned_to')->assertJsonMissingPath('data.to_name');
    }

    public function test_a_copy_keeps_the_lines_and_is_dated_today(): void
    {
        $id = $this->postJson('/api/v1/agreements', $this->payload(['assigned_to' => $this->seller->id, 'proposal_date' => '2026-01-01', 'valid_until' => '2026-01-11']))->assertCreated()->json('data.id');
        $copy = $this->postJson("/api/v1/agreements/{$id}/copy")->assertCreated()->json('data.id');
        $this->getJson("/api/v1/agreements/{$copy}")->assertJsonPath('data.value_cents', 192500)->assertJsonCount(2, 'data.items')->assertJsonPath('data.assigned_to.id', $this->seller->id)
            ->assertJsonPath('data.proposal_date', BusinessDay::date())->assertJsonPath('data.valid_until', BusinessDay::today()->addDays(10)->toDateString());
    }

    public function test_only_people_with_sales_access_see_or_move_them(): void
    {
        $proposal = $this->proposal();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]));
        $this->getJson('/api/v1/proposals')->assertOk();
        $this->getJson('/api/v1/proposals/board')->assertOk();
        $this->postJson("/api/v1/proposals/{$proposal->id}/state", ['revision' => 1, 'state' => 'sent'])->assertForbidden();
        $this->postJson("/api/v1/proposals/{$proposal->id}/convert", ['to' => 'invoice'])->assertForbidden();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]));
        foreach (['', '/summary', '/board', '/export'] as $path) {
            $this->getJson('/api/v1/proposals'.$path)->assertForbidden();
        }
    }
}
