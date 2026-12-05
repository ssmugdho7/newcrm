<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CreditNoteTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function document(CustomerAccount $account, string $kind, int $cents, string $status = 'published'): SalesDocument
    {
        $document = new SalesDocument;
        $document->forceFill([
            'customer_account_id' => $account->id, 'created_by' => User::factory()->create(['role' => UserRole::Admin])->id,
            'kind' => $kind, 'status' => $status, 'title' => ucfirst($kind), 'revision' => 1, 'issue_date' => now()->toDateString(),
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => $cents]], 'total_cents' => $cents, 'subtotal_cents' => $cents,
        ])->save();

        return $document;
    }

    public function test_staff_create_a_credit_note_and_apply_it_to_invoices_of_the_same_customer(): void
    {
        $account = CustomerAccount::factory()->create();
        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $this->as($staff);

        $id = $this->postJson('/api/v1/sales/documents', ['kind' => 'credit_note', 'customer_account_id' => $account->id, 'title' => 'Refund for delay', 'items' => [['description' => 'Credit', 'quantity' => 1, 'unit_cents' => 30000]], 'recurrence' => 'monthly'])
            ->assertCreated()->assertJsonPath('data.number', fn ($n) => str_starts_with($n, 'CN-'))->assertJsonPath('data.recurrence', null)->json('data.id');
        $invoice = $this->document($account, 'invoice', 20000);
        $second = $this->document($account, 'invoice', 50000);
        $foreign = $this->document(CustomerAccount::factory()->create(), 'invoice', 50000);

        $this->postJson("/api/v1/sales/documents/{$id}/apply-credit", ['invoice_id' => $invoice->id, 'amount_cents' => 100])->assertConflict();
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['revision' => 1, 'action' => 'publish'])->assertOk();

        $this->postJson("/api/v1/sales/documents/{$id}/apply-credit", ['invoice_id' => $foreign->id, 'amount_cents' => 100])->assertUnprocessable()->assertJsonValidationErrors('invoice_id');
        $this->postJson("/api/v1/sales/documents/{$id}/apply-credit", ['invoice_id' => $invoice->id, 'amount_cents' => 20001])->assertUnprocessable()->assertJsonValidationErrors('amount_cents');
        $this->postJson("/api/v1/sales/documents/{$id}/apply-credit", ['invoice_id' => $invoice->id, 'amount_cents' => 20000])->assertCreated();
        $this->postJson("/api/v1/sales/documents/{$id}/apply-credit", ['invoice_id' => $second->id, 'amount_cents' => 10001])->assertUnprocessable();
        $paymentId = $this->postJson("/api/v1/sales/documents/{$id}/apply-credit", ['invoice_id' => $second->id, 'amount_cents' => 10000])->assertCreated()->json('data.id');

        $this->assertSame(0, $invoice->fresh()->balanceCents());
        $this->assertSame(40000, $second->fresh()->balanceCents());
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.credit_left_cents', 0)->assertJsonCount(2, 'data.applied_to')
            ->assertJsonPath('data.public_path', null);
        $this->getJson("/api/v1/sales/documents/{$second->id}")->assertJsonPath('data.payments.0.method', 'credit')->assertJsonPath('data.payments.0.credit_note_id', $id);
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['revision' => 2, 'action' => 'void'])->assertConflict();

        // Removing the applied credit gives it back to the credit note, and it never counts as money collected.
        $this->getJson('/api/v1/finance/summary?year='.now()->year)->assertJsonPath('data.totals.collected_cents', 0);
        $this->deleteJson("/api/v1/sales/payments/{$paymentId}")->assertNoContent();
        $this->assertSame(10000, SalesDocument::find($id)->total_cents - SalesDocument::find($id)->paid_cents);
        $this->assertSame(50000, $second->fresh()->balanceCents());
    }

    public function test_contacts_with_the_invoices_right_see_credit_notes(): void
    {
        $account = CustomerAccount::factory()->create();
        $credit = $this->document($account, 'credit_note', 5000);
        $billing = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::INVOICES]]);
        $estimates = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::ESTIMATES]]);

        $this->as($billing);
        $this->getJson("/api/v1/portal/documents/{$credit->id}")->assertOk()->assertJsonPath('data.credit_left_cents', 5000);
        $this->as($estimates);
        $this->getJson("/api/v1/portal/documents/{$credit->id}")->assertNotFound();
    }
}
