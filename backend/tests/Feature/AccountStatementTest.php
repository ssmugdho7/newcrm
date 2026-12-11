<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AccountStatementTest extends TestCase
{
    use RefreshDatabase;

    private User $author;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function document(CustomerAccount $account, string $kind, int $cents, string $issued, string $status = 'published'): SalesDocument
    {
        $document = new SalesDocument;
        $document->forceFill([
            'customer_account_id' => $account->id, 'created_by' => $this->author->id, 'kind' => $kind, 'status' => $status, 'title' => ucfirst($kind),
            'revision' => 1, 'issue_date' => $issued, 'due_date' => $kind === 'invoice' ? date('Y-m-d', strtotime($issued.' +30 days')) : null,
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => $cents]], 'total_cents' => $cents, 'subtotal_cents' => $cents,
        ])->save();

        return $document;
    }

    private function pay(SalesDocument $invoice, int $cents, string $on, string $method = 'check', ?SalesDocument $credit = null): void
    {
        $payment = new SalesPayment;
        $payment->forceFill(['sales_document_id' => $invoice->id, 'amount_cents' => $cents, 'paid_on' => $on, 'method' => $method, 'reference' => $method === 'check' ? '#1042' : null,
            'credit_note_id' => $credit?->id, 'recorded_by' => $this->author->id])->save();
        $invoice->increment('paid_cents', $cents);
    }

    public function test_the_statement_carries_the_balance_in_and_lists_the_period_in_order(): void
    {
        $this->author = User::factory()->create(['role' => UserRole::Admin]);
        $account = CustomerAccount::factory()->create(['name' => 'Harbor Homes']);
        $other = CustomerAccount::factory()->create();
        $old = $this->document($account, 'invoice', 100000, '2027-01-10');
        $this->pay($old, 40000, '2027-01-20');
        $march = $this->document($account, 'invoice', 250000, '2027-03-05');
        $this->pay($march, 100000, '2027-03-05', 'card');
        $this->pay($old, 60000, '2027-03-12');
        $credit = $this->document($account, 'credit_note', 30000, '2027-03-15');
        $this->pay($march, 30000, '2027-03-16', SalesPayment::CREDIT, $credit);
        $this->document($account, 'invoice', 999900, '2027-03-20', 'draft');
        $this->document($account, 'invoice', 888800, '2027-03-21', 'void');
        $this->document($account, 'estimate', 777700, '2027-03-22');
        $this->document($account, 'invoice', 50000, '2027-04-02');
        $trashed = $this->document($account, 'invoice', 66600, '2027-03-25');
        $trashed->delete();
        $this->document($other, 'invoice', 12300, '2027-03-10');

        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $this->as($sales);
        $this->getJson("/api/v1/customers/{$account->id}/statement?from=2027-03-31&to=2027-03-01")->assertUnprocessable()->assertJsonValidationErrors('to');
        $statement = $this->getJson("/api/v1/customers/{$account->id}/statement?from=2027-03-01&to=2027-03-31")->assertOk()
            ->assertJsonPath('data.customer.name', 'Harbor Homes')
            ->assertJsonPath('data.opening_balance_cents', 60000)
            ->assertJsonPath('data.invoiced_cents', 250000)
            ->assertJsonPath('data.paid_cents', 160000)
            ->assertJsonPath('data.credited_cents', 30000)
            ->assertJsonPath('data.balance_due_cents', 120000)
            ->json('data.lines');
        $this->assertSame(['invoice', 'payment', 'payment', 'credit_note'], array_column($statement, 'type'));
        $this->assertSame([310000, 210000, 150000, 120000], array_column($statement, 'balance_cents'));
        $this->assertStringContainsString('check, #1042', $statement[2]['description']);
        $this->getJson("/api/v1/customers/{$other->id}/statement?from=2027-03-01&to=2027-03-31")->assertOk()->assertJsonPath('data.balance_due_cents', 12300);
        $this->getJson('/api/v1/customers/999999/statement?from=2027-03-01&to=2027-03-31')->assertNotFound();

        $this->as(User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]));
        $this->getJson("/api/v1/customers/{$account->id}/statement?from=2027-03-01&to=2027-03-31")->assertForbidden();

        $billing = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::INVOICES]]);
        $site = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::PROJECTS]]);
        $this->as($site);
        $this->getJson('/api/v1/portal/statement?from=2027-03-01&to=2027-03-31')->assertForbidden();
        $this->getJson("/api/v1/customers/{$account->id}/statement?from=2027-03-01&to=2027-03-31")->assertForbidden();
        $this->as($billing);
        $this->getJson('/api/v1/portal/statement?from=2027-01-01&to=2027-12-31')->assertOk()
            ->assertJsonPath('data.opening_balance_cents', 0)->assertJsonPath('data.balance_due_cents', 170000)->assertJsonCount(7, 'data.lines');
    }
}
