<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\StoreOrder;
use App\Models\StoreProduct;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OnlineStoreTest extends TestCase
{
    use RefreshDatabase;

    public function test_staff_keep_the_catalog_and_a_customer_order_becomes_an_invoice(): void
    {
        Storage::fake('local');
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $seller = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $account = CustomerAccount::factory()->create(['name' => 'Rivera Home']);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::INVOICES]]);
        $noInvoices = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::SUPPORT]]);

        // Off until an administrator installs the add-on.
        $this->getJson('/api/v1/public/store')->assertNotFound();
        Sanctum::actingAs($admin);
        $this->postJson('/api/v1/addons/online-store/install')->assertOk();

        Sanctum::actingAs($viewer);
        $this->postJson('/api/v1/store/products', ['name' => 'Gutter cleaning', 'price_cents' => 45000])->assertForbidden();
        Sanctum::actingAs($seller);
        $gutters = $this->post('/api/v1/store/products', [
            'name' => 'Gutter cleaning', 'category' => 'Cleaning', 'price_cents' => 45000, 'sale_price_cents' => 40000, 'sale_ends_on' => now()->addWeek()->toDateString(),
            'image' => UploadedFile::fake()->image('gutters.jpg', 40, 40),
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.current_price_cents', 40000)->assertJsonMissingPath('data.image_blob')->json('data.id');
        $this->postJson('/api/v1/store/products', ['name' => 'Bad sale', 'price_cents' => 100, 'sale_price_cents' => 200])->assertUnprocessable()->assertJsonValidationErrors('sale_price_cents');
        $hidden = $this->postJson('/api/v1/store/products', ['name' => 'Retired service', 'price_cents' => 1000, 'active' => false])->assertCreated()->json('data.id');
        $this->get("/api/v1/store/products/{$gutters}/image")->assertOk();

        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/public/store')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Gutter cleaning')->assertJsonMissingPath('data.0.active');
        $this->getJson('/api/v1/public/store?summary=1')->assertOk()->assertJsonPath('meta.count', 1)->assertJsonCount(0, 'data');
        $this->get("/api/v1/public/store/products/{$gutters}/image")->assertOk();
        $this->get("/api/v1/public/store/products/{$hidden}/image")->assertNotFound();

        Sanctum::actingAs($noInvoices);
        $this->postJson('/api/v1/portal/store/orders', ['items' => [['product_id' => $gutters, 'quantity' => 1]]])->assertForbidden();
        Sanctum::actingAs($customer);
        $this->postJson('/api/v1/portal/store/orders', ['items' => [['product_id' => $hidden, 'quantity' => 1]]])->assertUnprocessable();
        $this->postJson('/api/v1/portal/store/orders', ['items' => [['product_id' => $gutters, 'quantity' => 100]]])->assertUnprocessable();
        $invoiceId = $this->postJson('/api/v1/portal/store/orders', ['items' => [['product_id' => $gutters, 'quantity' => 2]], 'notes' => 'Back gate is open'])
            ->assertCreated()->assertJsonPath('data.total_cents', 80000)->json('data.invoice_id');
        $invoice = SalesDocument::query()->findOrFail($invoiceId);
        $this->assertSame(['invoice', 'published', $account->id, 80000], [$invoice->kind, $invoice->status, $invoice->customer_account_id, (int) $invoice->total_cents]);
        $this->getJson("/api/v1/portal/documents/{$invoiceId}")->assertOk();
        $this->assertSame(2, CrmNotification::query()->where('kind', 'store.order')->count()); // the administrator and the seller
        $this->assertSame([['product_id' => $gutters, 'option_id' => null, 'name' => 'Gutter cleaning', 'quantity' => 2, 'unit_cents' => 40000]], StoreOrder::sole()->items);

        // A choice sets the price of its line.
        Sanctum::actingAs($seller);
        $door = $this->postJson('/api/v1/store/products', ['name' => 'Garage door', 'price_cents' => 42500, 'options_json' => json_encode([
            ['group' => 'Door size', 'label' => '2 car garage', 'price_cents' => 290000], ['group' => null, 'label' => 'Haul away', 'price_cents' => 55000],
        ])])->assertCreated()->assertJsonPath('data.options.0.label', '2 car garage')->json('data');
        $this->postJson('/api/v1/store/products', ['name' => 'Bad', 'price_cents' => 1, 'options_json' => 'nope'])->assertUnprocessable()->assertJsonValidationErrors('options');
        Sanctum::actingAs($customer);
        $this->postJson('/api/v1/portal/store/orders', ['items' => [['product_id' => $door['id'], 'option_id' => $door['options'][0]['id'] + 99, 'quantity' => 1]]])->assertUnprocessable();
        $this->postJson('/api/v1/portal/store/orders', ['items' => [['product_id' => $door['id'], 'option_id' => $door['options'][0]['id'], 'quantity' => 1], ['product_id' => $door['id'], 'quantity' => 1]]])
            ->assertCreated()->assertJsonPath('data.total_cents', 332500);
        $this->assertSame('Garage door (Door size: 2 car garage)', StoreOrder::query()->latest('id')->first()->items[0]['name']);
        // Saving without choices keeps them; an empty list removes them.
        Sanctum::actingAs($seller);
        $this->postJson("/api/v1/store/products/{$door['id']}", ['name' => 'Garage door', 'price_cents' => 42500])->assertOk()->assertJsonCount(2, 'data.options');
        $this->postJson("/api/v1/store/products/{$door['id']}", ['name' => 'Garage door', 'price_cents' => 42500, 'options_json' => '[]'])->assertOk()->assertJsonCount(0, 'data.options');

        Sanctum::actingAs($viewer);
        $this->getJson('/api/v1/store/products')->assertOk()->assertJsonCount(3, 'data')->assertJsonPath('meta.orders.1.customer', 'Rivera Home')->assertJsonPath('meta.orders.1.paid', false);
        Sanctum::actingAs($seller);
        $this->deleteJson("/api/v1/store/products/{$gutters}")->assertUnprocessable();
        $this->deleteJson("/api/v1/store/products/{$gutters}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSame(2, StoreProduct::query()->count());
        $this->assertSame([], Storage::disk('local')->files('store-images'));
    }
}
