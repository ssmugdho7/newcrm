<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesItem;
use App\Models\SalesItemGroup;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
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

    public function test_sales_managers_import_items_from_a_csv_after_checking_it(): void
    {
        $roofing = SalesItemGroup::query()->create(['name' => 'Roofing']);
        $existing = SalesItem::query()->create(['description' => 'Gutter cleaning', 'long_description' => 'Front and back', 'unit' => 'Visit', 'rate_cents' => 15000]);
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        // Excel's BOM, semicolons, a dollar sign and a thousands separator, a new group, a repeated row and bad rows.
        $csv = fn () => UploadedFile::fake()->createWithContent('items.csv', "\xEF\xBB\xBFItem;Long description;Price;Unit;Category\n"
            ."Shingle repair;Up to 10 shingles;\$1,250.50;Job;roofing\n"
            ."Gutter cleaning;;175;;\n"
            ."Deck stain;Per square foot;3.25;sq ft;Decks\n"
            ."Deck stain;again;4;;\n"
            .";No name;10;;\n"
            ."Free estimate;;free;;\n");

        $this->as($viewer);
        $this->post('/api/v1/sales/items/import', ['file' => $csv(), 'existing' => 'skip'], ['Accept' => 'application/json'])->assertForbidden();

        $this->as($manager);
        $this->post('/api/v1/sales/items/import', ['file' => UploadedFile::fake()->createWithContent('x.csv', "Name,Notes\nA,b\n"), 'existing' => 'skip'], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $check = $this->post('/api/v1/sales/items/import', ['file' => $csv(), 'existing' => 'skip', 'dry_run' => 1], ['Accept' => 'application/json'])->assertOk()->json('data');
        $this->assertSame([true, 2, 0, ['Decks'], 4], [$check['dry_run'], $check['new'], $check['updated'], $check['new_groups'], $check['skipped_count']]);
        $this->assertSame(['This item is already in the price list.', 'The same item is on row 4 too.', 'The description is empty.', 'Rate must be an amount like 125 or 1,250.50.'], array_column($check['skipped'], 'reason'));
        $this->assertSame([1, 1], [SalesItem::query()->count(), SalesItemGroup::query()->count()], 'a check saves nothing');

        $this->post('/api/v1/sales/items/import', ['file' => $csv(), 'existing' => 'update'], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.new', 2)->assertJsonPath('data.updated', 1)->assertJsonPath('data.skipped_count', 3);
        $shingle = SalesItem::query()->where('description', 'Shingle repair')->sole();
        $this->assertSame([125050, 'Job', $roofing->id, 'Up to 10 shingles'], [$shingle->rate_cents, $shingle->unit, $shingle->sales_item_group_id, $shingle->long_description]);
        $this->assertSame('Decks', SalesItem::query()->where('description', 'Deck stain')->sole()->group->name);
        // An update changes the price and keeps details the file left blank.
        $this->assertSame([17500, 'Front and back', 'Visit'], [$existing->fresh()->rate_cents, $existing->fresh()->long_description, $existing->fresh()->unit]);
    }
}
