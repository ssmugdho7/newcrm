<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\User;
use App\Models\Vendor;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PurchasingItemsTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_purchasing_staff_keep_an_item_list_that_orders_offer(): void
    {
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $reader = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_VIEW]]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $vendor = new Vendor;
        $vendor->forceFill(['type' => 'supplier', 'name' => 'ABC Supply', 'active' => true, 'created_by' => $buyer->id])->save();

        $this->as($buyer);
        $this->postJson('/api/v1/purchasing-items', ['name' => '', 'cost_cents' => -1])->assertUnprocessable()->assertJsonValidationErrors(['name', 'cost_cents']);
        $id = $this->postJson('/api/v1/purchasing-items', ['code' => 'SH-30', 'name' => 'Architectural shingles', 'category' => 'Roofing', 'unit' => 'bundle', 'cost_cents' => 3850, 'vendor_id' => $vendor->id])
            ->assertCreated()->assertJsonPath('data.vendor.name', 'ABC Supply')->assertJsonPath('data.active', true)->json('data.id');
        $old = $this->postJson('/api/v1/purchasing-items', ['name' => 'Old felt', 'cost_cents' => 100, 'active' => false])->assertCreated()->json('data.id');
        $this->getJson('/api/v1/purchasing-items')->assertJsonCount(1, 'data')->assertJsonPath('meta.categories', ['Roofing']);
        $this->getJson('/api/v1/purchasing-items?show=retired')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $old);
        $this->getJson('/api/v1/purchasing-items?show=all&q=sh-30')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/purchase-orders/options')->assertJsonCount(1, 'data.items')->assertJsonPath('data.items.0.cost_cents', 3850);

        $this->patchJson("/api/v1/purchasing-items/{$id}", ['name' => 'Architectural shingles', 'cost_cents' => 4000, 'active' => false])->assertOk()->assertJsonPath('data.vendor', null);
        $this->getJson('/api/v1/purchase-orders/options')->assertJsonCount(0, 'data.items');

        $this->as($reader);
        $this->getJson('/api/v1/purchasing-items?show=all')->assertOk()->assertJsonCount(2, 'data');
        $this->postJson('/api/v1/purchasing-items', ['name' => 'X', 'cost_cents' => 1])->assertForbidden();
        $this->deleteJson("/api/v1/purchasing-items/{$id}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->as($sales);
        $this->getJson('/api/v1/purchasing-items')->assertForbidden();

        $this->as($buyer);
        $this->deleteJson("/api/v1/purchasing-items/{$id}", ['confirmation' => 'yes'])->assertUnprocessable();
        $this->deleteJson("/api/v1/purchasing-items/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseMissing('purchasing_items', ['id' => $id]);
    }
}
