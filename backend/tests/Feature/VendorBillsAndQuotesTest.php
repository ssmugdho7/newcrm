<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\User;
use App\Models\Vendor;
use App\Support\BusinessDay;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class VendorBillsAndQuotesTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function vendor(User $by, string $name = 'Ace Roofing', bool $active = true): Vendor
    {
        $vendor = new Vendor;
        $vendor->forceFill(['type' => 'subcontractor', 'name' => $name, 'active' => $active, 'created_by' => $by->id])->save();

        return $vendor;
    }

    public function test_bills_track_payments_balance_and_due_dates_with_access_rules(): void
    {
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE, Permissions::SALES_MANAGE]]);
        $reader = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_VIEW]]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $vendor = $this->vendor($buyer);
        $other = $this->vendor($buyer, 'Lumber Co');
        $project = Project::factory()->create();

        $this->as($buyer);
        $this->postJson('/api/v1/vendor-bills', ['vendor_id' => $vendor->id, 'title' => 'Roof', 'amount_cents' => 1000, 'billed_on' => '2026-12-01', 'due_on' => '2026-11-01'])
            ->assertUnprocessable()->assertJsonValidationErrors('due_on');
        $id = $this->postJson('/api/v1/vendor-bills', ['vendor_id' => $vendor->id, 'project_id' => $project->id, 'number' => 'INV-77', 'title' => 'Roof labor',
            'amount_cents' => 500000, 'billed_on' => now()->subDays(40)->toDateString(), 'due_on' => now()->subDays(10)->toDateString()])
            ->assertCreated()->assertJsonPath('data.state', 'unpaid')->assertJsonPath('data.overdue', true)->assertJsonPath('data.balance_cents', 500000)->json('data.id');
        $this->getJson('/api/v1/vendor-bills?state=overdue')->assertJsonCount(1, 'data')->assertJsonPath('meta.owed_cents', 500000)->assertJsonPath('meta.overdue_cents', 500000);

        $this->postJson("/api/v1/vendor-bills/{$id}/payments", ['revision' => 1, 'amount_cents' => 600000, 'paid_on' => now()->toDateString(), 'method' => 'check'])
            ->assertUnprocessable()->assertJsonValidationErrors('amount_cents');
        $this->postJson("/api/v1/vendor-bills/{$id}/payments", ['revision' => 1, 'amount_cents' => 200000, 'paid_on' => now()->addDay()->toDateString(), 'method' => 'check'])
            ->assertUnprocessable()->assertJsonValidationErrors('paid_on');
        $payment = $this->postJson("/api/v1/vendor-bills/{$id}/payments", ['revision' => 1, 'amount_cents' => 200000, 'paid_on' => now()->toDateString(), 'method' => 'check', 'reference' => '#1042'])
            ->assertCreated()->assertJsonPath('data.state', 'partly_paid')->assertJsonPath('data.balance_cents', 300000)->json('data.payments.0.id');
        $this->postJson("/api/v1/vendor-bills/{$id}/payments", ['revision' => 1, 'amount_cents' => 1, 'paid_on' => now()->toDateString(), 'method' => 'cash'])->assertConflict();
        $this->patchJson("/api/v1/vendor-bills/{$id}", ['revision' => 2, 'vendor_id' => $vendor->id, 'title' => 'X', 'amount_cents' => 1, 'billed_on' => '2026-12-01'])->assertConflict();
        $this->postJson("/api/v1/vendor-bills/{$id}/transition", ['revision' => 2, 'action' => 'void'])->assertConflict();
        $this->deleteJson("/api/v1/vendor-bills/{$id}", ['revision' => 2, 'confirmation' => 'DELETE'])->assertConflict();
        $this->deleteJson("/api/v1/vendors/{$vendor->id}", ['confirmation' => 'DELETE'])->assertConflict();

        $this->postJson("/api/v1/vendor-bills/{$id}/payments", ['revision' => 2, 'amount_cents' => 300000, 'paid_on' => now()->toDateString(), 'method' => 'bank_transfer'])
            ->assertJsonPath('data.state', 'paid')->assertJsonPath('data.overdue', false);
        $this->deleteJson("/api/v1/vendor-bills/{$id}/payments/{$payment}", ['revision' => 3, 'confirmation' => 'delete'])->assertUnprocessable();
        $this->deleteJson("/api/v1/vendor-bills/{$id}/payments/{$payment}", ['revision' => 3, 'confirmation' => 'DELETE'])
            ->assertOk()->assertJsonPath('data.state', 'partly_paid')->assertJsonPath('data.paid_cents', 300000);

        $expense = $this->postJson("/api/v1/vendor-bills/{$id}/expense", ['revision' => 4])->assertOk()->json('data.expense.id');
        $this->assertDatabaseHas('expenses', ['id' => $expense, 'amount_cents' => 500000, 'category' => 'subcontractor', 'project_id' => $project->id, 'vendor_id' => $vendor->id]);
        $this->postJson("/api/v1/vendor-bills/{$id}/expense", ['revision' => 5])->assertConflict();
        $this->getJson("/api/v1/vendors/{$vendor->id}")->assertJsonPath('data.owed_cents', 200000)->assertJsonPath('data.bills.0.number', 'INV-77');

        // A bill against an order must use the order's vendor; booking one stops booking the other twice.
        $order = $this->postJson('/api/v1/purchase-orders', ['vendor_id' => $vendor->id, 'title' => 'Shingles', 'items' => [['description' => 'Bundle', 'quantity' => 10, 'unit_cents' => 3000]]])->json('data.id');
        $this->postJson("/api/v1/purchase-orders/{$order}/transition", ['revision' => 1, 'action' => 'send']);
        $this->postJson("/api/v1/purchase-orders/{$order}/transition", ['revision' => 2, 'action' => 'receive']);
        $this->postJson('/api/v1/vendor-bills', ['vendor_id' => $other->id, 'purchase_order_id' => $order, 'title' => 'Shingles', 'amount_cents' => 30000, 'billed_on' => now()->toDateString()])
            ->assertUnprocessable()->assertJsonValidationErrors('purchase_order_id');
        $second = $this->postJson('/api/v1/vendor-bills', ['vendor_id' => $vendor->id, 'purchase_order_id' => $order, 'title' => 'Shingles', 'amount_cents' => 30000, 'billed_on' => now()->toDateString()])
            ->assertCreated()->assertJsonPath('data.order.id', $order)->json('data.id');
        $this->postJson("/api/v1/vendor-bills/{$second}/expense", ['revision' => 1])->assertOk();
        $this->postJson("/api/v1/purchase-orders/{$order}/expense", ['revision' => 3])->assertConflict();

        $third = $this->postJson('/api/v1/vendor-bills', ['vendor_id' => $other->id, 'title' => 'Wrong bill', 'amount_cents' => 100, 'billed_on' => now()->toDateString()])->json('data.id');
        $this->postJson("/api/v1/vendor-bills/{$third}/transition", ['revision' => 1, 'action' => 'void'])->assertJsonPath('data.state', 'void')->assertJsonPath('data.balance_cents', 0);
        $this->postJson("/api/v1/vendor-bills/{$third}/payments", ['revision' => 2, 'amount_cents' => 1, 'paid_on' => now()->toDateString(), 'method' => 'cash'])->assertConflict();
        $this->deleteJson("/api/v1/vendor-bills/{$third}", ['revision' => 2, 'confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSoftDeleted('vendor_bills', ['id' => $third]);

        $this->as($reader);
        $this->getJson('/api/v1/vendor-bills')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson("/api/v1/vendor-bills/{$id}")->assertOk();
        $this->getJson('/api/v1/vendor-bills/options')->assertForbidden();
        $this->postJson("/api/v1/vendor-bills/{$id}/payments", ['revision' => 5, 'amount_cents' => 1, 'paid_on' => now()->toDateString(), 'method' => 'cash'])->assertForbidden();
        foreach ([$sales, $client] as $denied) {
            $this->as($denied);
            $this->getJson('/api/v1/vendor-bills')->assertForbidden();
            $this->getJson("/api/v1/vendor-bills/{$id}")->assertForbidden();
        }
    }

    public function test_a_bill_or_order_is_free_again_once_its_expense_is_in_trash(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $vendor = $this->vendor($admin);
        $this->as($admin);
        $order = $this->postJson('/api/v1/purchase-orders', ['vendor_id' => $vendor->id, 'title' => 'Shingles', 'items' => [['description' => 'Bundle', 'quantity' => 10, 'unit_cents' => 3000]]])->json('data.id');
        $this->postJson("/api/v1/purchase-orders/{$order}/transition", ['revision' => 1, 'action' => 'send'])->assertOk();
        $this->postJson("/api/v1/purchase-orders/{$order}/transition", ['revision' => 2, 'action' => 'receive'])->assertOk();
        $values = ['vendor_id' => $vendor->id, 'purchase_order_id' => $order, 'title' => 'Shingles', 'amount_cents' => 30000, 'billed_on' => '2026-12-01'];
        $bill = $this->postJson('/api/v1/vendor-bills', $values)->assertCreated()->json('data.id');

        $expense = $this->postJson("/api/v1/vendor-bills/{$bill}/expense", ['revision' => 1])->assertOk()->json('data.expense.id');
        $this->patchJson("/api/v1/vendor-bills/{$bill}", ['revision' => 2] + $values)->assertConflict();
        $this->postJson("/api/v1/purchase-orders/{$order}/expense", ['revision' => 3])->assertConflict();

        // With the expense in Trash the bill can be edited, and the cost booked from the order instead.
        $this->deleteJson("/api/v1/expenses/{$expense}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->patchJson("/api/v1/vendor-bills/{$bill}", ['revision' => 2] + $values)->assertOk()->assertJsonPath('data.expense', null);
        $second = $this->postJson("/api/v1/purchase-orders/{$order}/expense", ['revision' => 3])->assertOk()->json('data.expense.id');
        $this->getJson("/api/v1/vendor-bills/{$bill}")->assertJsonPath('data.order.booked', true);
        $this->postJson("/api/v1/vendor-bills/{$bill}/expense", ['revision' => 3])->assertConflict();

        $this->deleteJson("/api/v1/expenses/{$second}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson("/api/v1/vendor-bills/{$bill}")->assertJsonPath('data.order.booked', false);
        $this->postJson("/api/v1/vendor-bills/{$bill}/expense", ['revision' => 3])->assertOk();
    }

    public function test_an_accepted_quote_becomes_one_draft_order(): void
    {
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $reader = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_VIEW]]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $vendor = $this->vendor($buyer);

        $this->as($buyer);
        $id = $this->postJson('/api/v1/vendor-quotes', ['vendor_id' => $vendor->id, 'number' => 'Q-9', 'title' => 'Tear-off and reroof', 'amount_cents' => 1250000,
            'quoted_on' => now()->subDays(30)->toDateString(), 'valid_until' => BusinessDay::today()->subDay()->toDateString(), 'notes' => 'Includes dumpster.'])
            ->assertCreated()->assertJsonPath('data.status', 'received')->assertJsonPath('data.expired', true)->json('data.id');
        $this->postJson("/api/v1/vendor-quotes/{$id}/order", ['revision' => 1])->assertConflict();
        $this->postJson("/api/v1/vendor-quotes/{$id}/transition", ['revision' => 1, 'action' => 'decline'])->assertJsonPath('data.status', 'declined');
        $this->patchJson("/api/v1/vendor-quotes/{$id}", ['revision' => 2, 'vendor_id' => $vendor->id, 'title' => 'X', 'amount_cents' => 1])->assertConflict();
        $this->postJson("/api/v1/vendor-quotes/{$id}/transition", ['revision' => 2, 'action' => 'reopen'])->assertJsonPath('data.status', 'received');
        $this->postJson("/api/v1/vendor-quotes/{$id}/transition", ['revision' => 3, 'action' => 'accept'])->assertJsonPath('data.status', 'accepted');

        $order = $this->postJson("/api/v1/vendor-quotes/{$id}/order", ['revision' => 4])->assertCreated()->json('data.created_order_id');
        $this->getJson("/api/v1/purchase-orders/{$order}")->assertJsonPath('data.status', 'draft')->assertJsonPath('data.total_cents', 1250000)
            ->assertJsonPath('data.items.0.description', 'Tear-off and reroof')->assertJsonPath('data.vendor.id', $vendor->id);
        $this->postJson("/api/v1/vendor-quotes/{$id}/order", ['revision' => 5])->assertConflict();
        $this->postJson("/api/v1/vendor-quotes/{$id}/transition", ['revision' => 5, 'action' => 'reopen'])->assertConflict();
        $this->getJson("/api/v1/vendors/{$vendor->id}")->assertJsonPath('data.quotes.0.status', 'accepted');

        $this->as($reader);
        $this->getJson('/api/v1/vendor-quotes')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson("/api/v1/vendor-quotes/{$id}/transition", ['revision' => 5, 'action' => 'reopen'])->assertForbidden();
        $this->as($sales);
        $this->getJson('/api/v1/vendor-quotes')->assertForbidden();

        $this->as($buyer);
        $this->deleteJson("/api/v1/vendor-quotes/{$id}", ['revision' => 5])->assertUnprocessable();
        $this->deleteJson("/api/v1/vendor-quotes/{$id}", ['revision' => 5, 'confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/vendor-quotes')->assertJsonCount(0, 'data');
    }
}
