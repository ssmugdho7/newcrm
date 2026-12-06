<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesItem;
use App\Models\SalesItemGroup;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SalesItemTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_reading_the_price_list_needs_sales_view_and_changes_need_sales_manage(): void
    {
        $plumbing = SalesItemGroup::query()->create(['name' => 'Plumbing']);
        $faucet = SalesItem::query()->create(['description' => 'Faucet repair', 'long_description' => 'Leaky faucet or toilet', 'unit' => 'Hour', 'rate_cents' => 9500, 'sales_item_group_id' => $plumbing->id]);
        SalesItem::query()->create(['description' => 'Drywall patching', 'rate_cents' => 5000]);
        SalesItem::query()->create(['description' => 'Old roof rate', 'rate_cents' => 100, 'active' => false]);
        $plain = User::factory()->create(['role' => UserRole::Staff]);
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        foreach ([$plain, $customer] as $user) {
            $this->as($user);
            $this->getJson('/api/v1/sales/items')->assertForbidden();
        }

        $this->as($viewer);
        $this->getJson('/api/v1/sales/items')->assertOk()->assertJsonPath('meta.total', 2)->assertJsonPath('can_manage', false)
            ->assertJsonPath('data.0.description', 'Drywall patching')->assertJsonPath('groups.0.items_count', 1);
        $this->getJson('/api/v1/sales/items?q=toilet')->assertJsonCount(1, 'data')->assertJsonPath('data.0.rate_cents', 9500)->assertJsonPath('data.0.group.name', 'Plumbing');
        $this->getJson("/api/v1/sales/items?group={$plumbing->id}")->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/sales/items?group=0')->assertJsonPath('data.0.description', 'Drywall patching');
        $this->getJson('/api/v1/sales/items?status=inactive')->assertJsonPath('data.0.description', 'Old roof rate');
        $this->postJson('/api/v1/sales/items', ['description' => 'X', 'rate_cents' => 1])->assertForbidden();
        $this->patchJson("/api/v1/sales/items/{$faucet->id}", ['description' => 'X', 'rate_cents' => 1])->assertForbidden();
        $this->deleteJson("/api/v1/sales/items/{$faucet->id}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->postJson('/api/v1/sales/items/groups', ['name' => 'Roofing'])->assertForbidden();

        $this->as($manager);
        $this->getJson('/api/v1/sales/items')->assertJsonPath('can_manage', true);
        $this->postJson('/api/v1/sales/items', ['description' => 'Gutter clean', 'rate_cents' => -1])->assertUnprocessable()->assertJsonValidationErrors('rate_cents');
        $this->postJson('/api/v1/sales/items', ['description' => 'Gutter clean', 'rate_cents' => 100, 'sales_item_group_id' => 999])->assertUnprocessable()->assertJsonValidationErrors('sales_item_group_id');
        $roofing = $this->postJson('/api/v1/sales/items/groups', ['name' => ' Roofing '])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/sales/items/groups', ['name' => 'Roofing'])->assertUnprocessable();
        $id = $this->postJson('/api/v1/sales/items', ['description' => ' Gutter clean ', 'unit' => 'Each', 'rate_cents' => 17500, 'sales_item_group_id' => $roofing])
            ->assertCreated()->assertJsonPath('data.description', 'Gutter clean')->assertJsonPath('data.group.name', 'Roofing')->json('data.id');
        $this->patchJson("/api/v1/sales/items/{$id}", ['description' => 'Gutter clean', 'rate_cents' => 18000, 'active' => false])->assertOk()->assertJsonPath('data.active', false)->assertJsonPath('data.group', null);

        // Deleting a group keeps its items, with no group; deleting an item needs typed DELETE.
        $this->deleteJson("/api/v1/sales/items/groups/{$plumbing->id}")->assertUnprocessable();
        $this->deleteJson("/api/v1/sales/items/groups/{$plumbing->id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertNull($faucet->fresh()->sales_item_group_id);
        $this->deleteJson("/api/v1/sales/items/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseMissing('sales_items', ['id' => $id]);
    }
}
