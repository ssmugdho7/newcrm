<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private CustomerAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        CarbonImmutable::setTestNow('2026-12-04 10:00:00');
        $this->travelTo('2026-12-04 10:00:00');
        $this->account = CustomerAccount::factory()->create();
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
    }

    public function test_discount_and_tax_are_calculated_on_the_server(): void
    {
        $this->authenticate($this->admin);
        $this->postJson('/api/v1/sales/documents', $this->invoice(['discount_cents' => 5000, 'tax_basis_points' => 825, 'total_cents' => 1]))
            ->assertCreated()
            ->assertJsonPath('data.subtotal_cents', 100000)
            ->assertJsonPath('data.tax_cents', 7838)
            ->assertJsonPath('data.total_cents', 102838);

        $this->postJson('/api/v1/sales/documents', $this->invoice(['discount_cents' => 200000]))->assertUnprocessable()->assertJsonValidationErrors('discount_cents');
        $this->postJson('/api/v1/sales/documents', $this->invoice(['issue_date' => '2026-12-10', 'due_date' => '2026-12-01']))->assertUnprocessable()->assertJsonValidationErrors('due_date');
    }

    public function test_payments_update_the_balance_and_status(): void
    {
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->account->id]);
        $id = $this->publishedInvoice(['issue_date' => '2026-11-01', 'due_date' => '2026-11-30']);
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.payment_status', 'overdue')->assertJsonPath('data.balance_cents', 100000);

        $payment = ['amount_cents' => 40000, 'paid_on' => '2026-12-02', 'method' => 'check', 'reference' => '1042', 'note' => 'Internal note'];
        $this->postJson("/api/v1/sales/documents/{$id}/payments", ['amount_cents' => 100001] + $payment)->assertUnprocessable()->assertJsonValidationErrors('amount_cents');
        $this->postJson("/api/v1/sales/documents/{$id}/payments", ['paid_on' => '2026-12-05'] + $payment)->assertUnprocessable()->assertJsonValidationErrors('paid_on');
        $first = $this->postJson("/api/v1/sales/documents/{$id}/payments", $payment)->assertCreated()->json('data.id');
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.paid_cents', 40000)->assertJsonPath('data.payments.0.note', 'Internal note');

        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'void', 'revision' => 2])->assertConflict();
        $this->postJson("/api/v1/sales/documents/{$id}/payments", ['amount_cents' => 60000] + $payment)->assertCreated();
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.payment_status', 'paid')->assertJsonPath('data.balance_cents', 0);
        $this->getJson('/api/v1/sales/documents?payment=paid')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/sales/documents?payment=due')->assertJsonCount(0, 'data');

        $this->authenticate($client);
        $this->getJson("/api/v1/portal/documents/{$id}")->assertOk()->assertJsonPath('data.payments.0.note', null)->assertJsonPath('data.payment_status', 'paid')->assertJsonMissingPath('data.recurrence');
        $this->deleteJson("/api/v1/sales/payments/{$first}")->assertForbidden();

        $this->authenticate($this->admin);
        $this->deleteJson("/api/v1/sales/payments/{$first}")->assertNoContent();
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.paid_cents', 60000)->assertJsonPath('data.payment_status', 'overdue')->assertJsonCount(1, 'data.payments');
        $this->getJson('/api/v1/sales/documents?payment=overdue')->assertJsonCount(1, 'data');
    }

    public function test_payments_need_a_published_invoice_and_the_sales_grant(): void
    {
        $this->authenticate($this->admin);
        $draft = $this->postJson('/api/v1/sales/documents', $this->invoice())->json('data.id');
        $payment = ['amount_cents' => 100, 'paid_on' => '2026-12-01', 'method' => 'cash'];
        $this->postJson("/api/v1/sales/documents/{$draft}/payments", $payment)->assertConflict();

        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $this->authenticate($staff);
        $this->postJson("/api/v1/sales/documents/{$draft}/payments", $payment)->assertForbidden();
        $this->getJson('/api/v1/expenses')->assertForbidden();
        $this->getJson('/api/v1/finance/summary')->assertForbidden();
        $this->getJson('/api/v1/finance/options')->assertForbidden();
    }

    public function test_a_published_estimate_converts_to_one_invoice(): void
    {
        $this->authenticate($this->admin);
        $id = $this->postJson('/api/v1/sales/documents', $this->invoice(['kind' => 'estimate', 'issue_date' => '2026-12-01', 'due_date' => '2026-12-31', 'tax_basis_points' => 500]))->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/convert")->assertConflict();
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

        $invoice = $this->postJson("/api/v1/sales/documents/{$id}/convert")->assertCreated()
            ->assertJsonPath('data.kind', 'invoice')->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.total_cents', 105000)->assertJsonPath('data.due_date', '2027-01-03')->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/convert")->assertConflict();
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.converted_invoice.id', $invoice);
        $this->getJson("/api/v1/sales/documents/{$invoice}")->assertJsonPath('data.source.id', $id);
    }

    public function test_recurring_invoices_create_one_draft_per_period_until_the_end_date(): void
    {
        $id = $this->publishedInvoice(['issue_date' => '2026-10-31', 'due_date' => '2026-11-14', 'recurrence' => 'monthly', 'recurrence_ends_on' => '2027-01-15']);
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.next_recurs_on', '2026-11-30');

        $this->artisan('crm:recurring-invoices')->assertSuccessful();
        $this->artisan('crm:recurring-invoices')->assertSuccessful();
        $this->assertSame(1, SalesDocument::where('source_document_id', $id)->count());
        $copy = SalesDocument::where('source_document_id', $id)->first();
        $this->assertSame(['draft', '2026-11-30', '2026-12-14'], [$copy->status, $copy->issue_date->toDateString(), $copy->due_date->toDateString()]);
        $this->assertSame('2026-12-30', SalesDocument::find($id)->next_recurs_on->toDateString());

        $this->travelTo('2027-01-20');
        CarbonImmutable::setTestNow('2027-01-20');
        $this->artisan('crm:recurring-invoices')->assertSuccessful();
        $this->artisan('crm:recurring-invoices')->assertSuccessful();
        $this->assertSame(2, SalesDocument::where('source_document_id', $id)->count());
        $this->assertNull(SalesDocument::find($id)->next_recurs_on);
    }

    public function test_stopping_a_recurring_invoice(): void
    {
        $id = $this->publishedInvoice(['issue_date' => '2026-12-01', 'recurrence' => 'yearly']);
        $this->postJson("/api/v1/sales/documents/{$id}/stop-recurring", ['revision' => 2])->assertOk()->assertJsonPath('data.recurrence', null);
        $this->postJson("/api/v1/sales/documents/{$id}/stop-recurring", ['revision' => 3])->assertConflict();
        $estimate = $this->postJson('/api/v1/sales/documents', $this->invoice(['kind' => 'estimate', 'recurrence' => 'monthly']))->json('data');
        $this->assertNull($estimate['recurrence']);
    }

    public function test_expenses_and_finance_summary(): void
    {
        $this->authenticate($this->admin);
        $project = Project::factory()->create(['customer_account_id' => $this->account->id]);
        $other = CustomerAccount::factory()->create();
        $expense = ['category' => 'materials', 'title' => 'Lumber', 'vendor' => 'Home Depot', 'amount_cents' => 25000, 'spent_on' => '2026-03-10', 'billable' => true, 'project_id' => $project->id];
        $created = $this->postJson('/api/v1/expenses', $expense)->assertCreated()->assertJsonPath('data.customer.id', $this->account->id)->json('data.id');
        $this->postJson('/api/v1/expenses', ['customer_account_id' => $other->id] + $expense)->assertUnprocessable()->assertJsonValidationErrors('project_id');
        $this->postJson('/api/v1/expenses', ['category' => 'vehicle', 'title' => 'Fuel', 'amount_cents' => 5000, 'spent_on' => '2026-03-20'])->assertCreated();
        $this->postJson('/api/v1/expenses', ['category' => 'yachts', 'title' => 'x', 'amount_cents' => 1, 'spent_on' => '2026-03-20'])->assertUnprocessable();
        $this->getJson('/api/v1/expenses?category=materials')->assertJsonCount(1, 'data')->assertJsonPath('meta.total_cents', 25000);
        $this->getJson('/api/v1/expenses?q=depot')->assertJsonCount(1, 'data');
        $this->patchJson("/api/v1/expenses/{$created}", ['amount_cents' => 30000] + $expense)->assertOk()->assertJsonPath('data.amount_cents', 30000);

        $id = $this->publishedInvoice(['issue_date' => '2026-03-01', 'due_date' => '2026-10-01']);
        $this->postJson("/api/v1/sales/documents/{$id}/payments", ['amount_cents' => 20000, 'paid_on' => '2026-04-02', 'method' => 'card'])->assertCreated();
        $summary = $this->getJson('/api/v1/finance/summary?year=2026')->assertOk();
        $summary->assertJsonPath('data.totals.invoiced_cents', 100000)
            ->assertJsonPath('data.totals.collected_cents', 20000)
            ->assertJsonPath('data.totals.expenses_cents', 35000)
            ->assertJsonPath('data.totals.net_cents', -15000)
            ->assertJsonPath('data.totals.outstanding_cents', 80000)
            ->assertJsonPath('data.totals.overdue_count', 1)
            ->assertJsonPath('data.aging.days_61_90', 80000)
            ->assertJsonPath('data.months.2.invoiced_cents', 100000)
            ->assertJsonPath('data.expense_categories.0.category', 'materials')
            ->assertJsonPath('data.top_balances.0.balance_cents', 80000);

        $this->getJson('/api/v1/finance/options')->assertOk()->assertJsonPath('data.projects.0.customer_account_id', $this->account->id);
        $this->deleteJson("/api/v1/expenses/{$created}")->assertNoContent();
        $this->getJson('/api/v1/trash?type=expense')->assertOk()->assertJsonPath('data.0.title', 'Lumber');
    }

    private function invoice(array $overrides = []): array
    {
        return $overrides + [
            'title' => 'Deck build', 'customer_account_id' => $this->account->id, 'kind' => 'invoice',
            'items' => [['description' => 'Labor', 'quantity' => 2, 'unit_cents' => 50000]],
        ];
    }

    private function publishedInvoice(array $overrides = []): int
    {
        $this->authenticate($this->admin);
        $id = $this->postJson('/api/v1/sales/documents', $this->invoice($overrides))->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

        return $id;
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
