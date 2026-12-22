<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PurchasingTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_only_purchasing_staff_manage_vendors_and_their_files(): void
    {
        Storage::fake('local');
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        $this->as($buyer);
        $id = $this->postJson('/api/v1/vendors', ['type' => 'subcontractor', 'name' => 'Ace Roofing', 'trade' => 'Roofing', 'insurance_expires_on' => now()->addDays(10)->toDateString(), 'website' => 'https://ace.example'])
            ->assertCreated()->assertJsonPath('data.insurance_warning', 'expiring')->json('data.id');
        $this->postJson('/api/v1/vendors', ['type' => 'supplier', 'name' => 'Lumber Co'])->assertCreated()->assertJsonPath('data.insurance_warning', null);
        $this->postJson('/api/v1/vendors', ['type' => 'bank', 'name' => 'X'])->assertUnprocessable()->assertJsonValidationErrors('type');
        $this->getJson('/api/v1/vendors?type=subcontractor')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Ace Roofing');
        $this->getJson('/api/v1/vendors?q=lumber')->assertJsonCount(1, 'data');

        $file = $this->post("/api/v1/vendors/{$id}/files", ['file' => UploadedFile::fake()->create('COI 2027.pdf', 20, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');
        $this->post("/api/v1/vendors/{$id}/files", ['file' => UploadedFile::fake()->create('run.exe', 5)], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->getJson("/api/v1/vendors/{$id}")->assertJsonPath('data.files.0.name', 'COI 2027.pdf');
        $this->get("/api/v1/vendors/{$id}/files/{$file}")->assertOk()->assertHeader('Content-Type', 'application/octet-stream');
        $this->get('/api/v1/vendors/'.($id + 1)."/files/{$file}")->assertNotFound();

        foreach ([$sales, $client] as $denied) {
            $this->as($denied);
            $this->getJson('/api/v1/vendors')->assertForbidden();
            $this->getJson("/api/v1/vendors/{$id}/files/{$file}")->assertForbidden();
            $this->getJson('/api/v1/purchase-orders')->assertForbidden();
        }

        $this->as($buyer);
        $this->deleteJson("/api/v1/vendors/{$id}/files/{$file}", ['confirmation' => 'delete'])->assertUnprocessable();
        $this->deleteJson("/api/v1/vendors/{$id}/files/{$file}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSame([], Storage::disk('local')->files('vendor-files'));
        $this->deleteJson("/api/v1/vendors/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/vendors')->assertJsonCount(1, 'data');
    }

    public function test_an_order_moves_from_draft_to_received_and_is_booked_as_one_expense(): void
    {
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE, Permissions::SALES_MANAGE]]);
        $account = CustomerAccount::factory()->create();
        $project = Project::factory()->create(['customer_account_id' => $account->id]);
        $this->as($buyer);
        $vendor = $this->postJson('/api/v1/vendors', ['type' => 'subcontractor', 'name' => 'Ace Roofing'])->json('data.id');
        $inactive = $this->postJson('/api/v1/vendors', ['type' => 'supplier', 'name' => 'Old Co', 'active' => false])->json('data.id');

        $this->getJson('/api/v1/purchase-orders/options')->assertOk()->assertJsonCount(1, 'data.vendors')->assertJsonPath('data.projects.0.id', $project->id);
        $order = ['vendor_id' => $vendor, 'project_id' => $project->id, 'title' => 'Roof tear-off', 'items' => [
            ['description' => 'Labour', 'quantity' => 2, 'unit_cents' => 150000],
            ['description' => 'Dumpster', 'quantity' => 1, 'unit_cents' => 45000],
        ]];
        $this->postJson('/api/v1/purchase-orders', ['vendor_id' => $inactive] + $order)->assertUnprocessable()->assertJsonValidationErrors('vendor_id');
        $this->postJson('/api/v1/purchase-orders', ['items' => []] + $order)->assertUnprocessable()->assertJsonValidationErrors('items');
        $id = $this->postJson('/api/v1/purchase-orders', $order)->assertCreated()
            ->assertJsonPath('data.total_cents', 345000)->assertJsonPath('data.status', 'draft')->assertJsonPath('data.number', fn ($n) => str_starts_with($n, 'PO-'))->json('data.id');

        $this->postJson("/api/v1/purchase-orders/{$id}/transition", ['revision' => 1, 'action' => 'receive'])->assertConflict();
        $this->patchJson("/api/v1/purchase-orders/{$id}", ['revision' => 1, 'title' => 'Roof tear-off and haul'] + $order)->assertOk()->assertJsonPath('data.revision', 2);
        $this->patchJson("/api/v1/purchase-orders/{$id}", ['revision' => 1] + $order)->assertConflict();
        $this->postJson("/api/v1/purchase-orders/{$id}/transition", ['revision' => 2, 'action' => 'send'])->assertOk()->assertJsonPath('data.status', 'sent')
            ->assertJsonPath('data.ordered_on', BusinessDay::date());
        $this->patchJson("/api/v1/purchase-orders/{$id}", ['revision' => 3] + $order)->assertConflict();
        $this->postJson("/api/v1/purchase-orders/{$id}/expense", ['revision' => 3])->assertConflict();
        $this->deleteJson("/api/v1/purchase-orders/{$id}", ['revision' => 3, 'confirmation' => 'DELETE'])->assertConflict();
        $this->deleteJson("/api/v1/vendors/{$vendor}", ['confirmation' => 'DELETE'])->assertConflict();
        $this->postJson("/api/v1/purchase-orders/{$id}/transition", ['revision' => 3, 'action' => 'receive'])->assertOk()->assertJsonPath('data.status', 'received');

        $this->postJson("/api/v1/purchase-orders/{$id}/expense", ['revision' => 4, 'billable' => true])->assertOk()->assertJsonPath('data.expense.title', fn ($t) => str_contains($t, 'Roof tear-off and haul'));
        $this->postJson("/api/v1/purchase-orders/{$id}/expense", ['revision' => 5])->assertConflict();
        $this->assertDatabaseHas('expenses', ['vendor_id' => $vendor, 'amount_cents' => 345000, 'category' => 'subcontractor', 'project_id' => $project->id, 'customer_account_id' => $account->id, 'billable' => true]);
        $this->getJson("/api/v1/vendors/{$vendor}")->assertJsonPath('data.spent_cents', 345000)->assertJsonCount(1, 'data.orders');

        // Recording an expense also needs the sales right that owns expenses.
        $buyerOnly = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $this->as($buyerOnly);
        $second = $this->postJson('/api/v1/purchase-orders', $order)->json('data.id');
        $this->postJson("/api/v1/purchase-orders/{$second}/transition", ['revision' => 1, 'action' => 'cancel'])->assertOk();
        $this->postJson("/api/v1/purchase-orders/{$second}/expense", ['revision' => 2])->assertForbidden();
        $this->deleteJson("/api/v1/purchase-orders/{$second}", ['revision' => 2, 'confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson('/api/v1/purchase-orders?q=PO-'.$id)->assertJsonCount(1, 'data');
    }
}
