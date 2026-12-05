<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Http\Controllers\Api\V1\AgreementController;
use App\Http\Controllers\Api\V1\ExpenseController;
use App\Http\Controllers\Api\V1\FinanceReportController;
use App\Http\Controllers\Api\V1\PurchaseOrderController;
use App\Http\Controllers\Api\V1\RecordFileController;
use App\Http\Controllers\Api\V1\SalesDocumentController;
use App\Http\Controllers\Api\V1\SalesPaymentController;
use App\Http\Controllers\Api\V1\SalesSettingsController;
use App\Http\Controllers\Api\V1\VendorController;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\TaxRate;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ViewOnlyAccessTest extends TestCase
{
    use RefreshDatabase;

    private const SALES = [SalesDocumentController::class, SalesPaymentController::class, ExpenseController::class, FinanceReportController::class, AgreementController::class, SalesSettingsController::class, RecordFileController::class];

    private const PURCHASING = [VendorController::class, PurchaseOrderController::class];

    /** Staff routes of these controllers (portal and public links have their own rules). @return list<Route> */
    private function staffRoutes(array $controllers): array
    {
        return array_values(array_filter(app('router')->getRoutes()->getRoutes(), function (Route $route) use ($controllers): bool {
            [$class, $method] = array_pad(explode('@', (string) $route->getActionName()), 2, '');

            return in_array($class, $controllers, true) && ! str_starts_with($method, 'portal') && ! str_starts_with($method, 'public');
        }));
    }

    private function hit(Route $route, string $method): int
    {
        $uri = preg_replace_callback('/\{(\w+)\}/', fn (array $match) => match ($match[1]) {
            'type' => 'sales-document', 'kind' => 'invoice',
            // Bound models resolve before the controller runs, so use a real one to reach the check.
            'tax' => (string) TaxRate::query()->firstOrCreate(['name' => 'State', 'rate_milli' => 6000])->id,
            default => '999999',
        }, $route->uri());

        return $this->json($method, '/'.$uri, ['confirmation' => 'DELETE'])->getStatusCode();
    }

    public function test_see_grants_open_every_read_and_no_write(): void
    {
        foreach ([[Permissions::SALES_VIEW, self::SALES], [Permissions::PURCHASING_VIEW, self::PURCHASING]] as [$grant, $controllers]) {
            Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [$grant]]));
            $routes = $this->staffRoutes($controllers);
            $this->assertGreaterThan(5, count($routes));
            foreach ($routes as $route) {
                foreach (array_diff($route->methods(), ['HEAD']) as $method) {
                    $status = $this->hit($route, $method);
                    $name = "{$grant}: {$method} {$route->uri()}";
                    $method === 'GET' ? $this->assertNotSame(403, $status, "{$name} should be readable") : $this->assertSame(403, $status, "{$name} should be refused");
                }
            }
        }
    }

    public function test_manage_grants_include_seeing_and_the_grants_are_offered_on_the_staff_page(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $this->assertTrue($manager->hasPermission(Permissions::SALES_VIEW));
        $this->assertFalse($manager->hasPermission(Permissions::PURCHASING_VIEW));
        $this->assertContains(Permissions::SALES_VIEW, $manager->effectivePermissions());
        $viewer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]);
        $this->assertFalse($viewer->hasPermission(Permissions::SALES_MANAGE));
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id, 'permissions' => [Permissions::SALES_VIEW]]);
        $this->assertFalse($customer->hasPermission(Permissions::SALES_VIEW));

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $keys = collect($this->getJson('/api/v1/staff-members')->assertOk()->json('permissions'))->pluck('key');
        $this->assertContains(Permissions::SALES_VIEW, $keys);
        $this->assertContains(Permissions::PURCHASING_VIEW, $keys);
        $this->patchJson("/api/v1/staff-members/{$viewer->id}", ['permissions' => [Permissions::SALES_VIEW, Permissions::PURCHASING_VIEW]])->assertOk();
        $this->assertSame([Permissions::SALES_VIEW, Permissions::PURCHASING_VIEW], $viewer->fresh()->permissions);
        // Ticking both see and manage keeps only manage, and the Staff page shows what was granted.
        $this->patchJson("/api/v1/staff-members/{$viewer->id}", ['permissions' => [Permissions::SALES_VIEW, Permissions::SALES_MANAGE]])->assertOk()
            ->assertJsonPath('data.permissions', [Permissions::SALES_MANAGE]);
        $this->assertSame([Permissions::SALES_MANAGE], $viewer->fresh()->permissions);
    }

    public function test_a_viewer_reads_a_real_invoice_its_pdf_and_files_but_cannot_change_them(): void
    {
        Storage::fake('local');
        $account = CustomerAccount::factory()->create();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $id = $this->postJson('/api/v1/sales/documents', ['title' => 'Roof', 'customer_account_id' => $account->id, 'kind' => 'invoice',
            'items' => [['description' => 'Shingles', 'quantity' => 1, 'unit_cents' => 1000]]])->assertCreated()->json('data.id');
        $file = $this->post("/api/v1/records/sales-document/{$id}/files", ['file' => UploadedFile::fake()->create('quote.pdf', 5, 'application/pdf')], ['Accept' => 'application/json'])->assertCreated()->json('data.id');

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]));
        $this->getJson('/api/v1/sales/documents')->assertOk()->assertJsonPath('data.0.id', $id);
        $this->getJson("/api/v1/sales/documents/{$id}")->assertOk();
        $this->assertStringStartsWith('%PDF-', $this->get("/api/v1/sales/documents/{$id}/pdf")->assertOk()->getContent());
        $this->getJson("/api/v1/records/sales-document/{$id}/files")->assertOk()->assertJsonCount(1, 'data');
        $this->get("/api/v1/records/sales-document/{$id}/files/{$file}")->assertOk();
        $this->patchJson("/api/v1/sales/documents/{$id}", ['title' => 'Changed'])->assertForbidden();
        $this->postJson("/api/v1/sales/documents/{$id}/payments", ['amount_cents' => 100, 'method' => 'cash', 'paid_on' => '2026-12-01'])->assertForbidden();
        $this->deleteJson("/api/v1/records/sales-document/{$id}/files/{$file}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->assertTrue(CustomerFile::query()->whereKey($file)->exists());
    }
}
