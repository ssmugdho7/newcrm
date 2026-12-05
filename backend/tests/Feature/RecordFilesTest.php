<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RecordFilesTest extends TestCase
{
    use RefreshDatabase;

    private function invoice(CustomerAccount $account): int
    {
        return $this->postJson('/api/v1/sales/documents', [
            'title' => 'Roof', 'customer_account_id' => $account->id, 'kind' => 'invoice',
            'items' => [['description' => 'Shingles', 'quantity' => 1, 'unit_cents' => 1000]],
        ])->assertCreated()->json('data.id');
    }

    public function test_sales_staff_attach_a_file_to_an_invoice_and_share_it_with_the_customer(): void
    {
        Storage::fake('local');
        $account = CustomerAccount::factory()->create();
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $staff = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        Sanctum::actingAs($staff);
        $invoice = $this->invoice($account);

        $shared = $this->post("/api/v1/records/sales-document/{$invoice}/files", [
            'file' => UploadedFile::fake()->create('signed quote.pdf', 20, 'application/pdf'), 'customer_visible' => '1',
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.name', 'signed quote.pdf')->assertJsonPath('data.customer_visible', true)->json('data.id');
        $private = $this->post("/api/v1/records/sales-document/{$invoice}/files", [
            'file' => UploadedFile::fake()->create('margin.xlsx', 10),
        ], ['Accept' => 'application/json'])->assertCreated()->assertJsonPath('data.customer_visible', false)->json('data.id');

        $file = CustomerFile::query()->findOrFail($shared);
        $this->assertSame([$account->id, $invoice, $staff->id, false], [$file->customer_account_id, $file->sales_document_id, $file->uploaded_by, $file->customer_upload]);
        Storage::disk('local')->assertExists($file->storagePath());
        $this->getJson("/api/v1/records/sales-document/{$invoice}/files")->assertOk()->assertJsonCount(2, 'data');
        $this->get("/api/v1/records/sales-document/{$invoice}/files/{$shared}")->assertOk();

        // The customer sees only the shared one in their Files.
        Sanctum::actingAs($client);
        $this->getJson('/api/v1/files')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $shared);
        $this->getJson("/api/v1/records/sales-document/{$invoice}/files")->assertForbidden();
        $this->post("/api/v1/records/sales-document/{$invoice}/files", ['file' => UploadedFile::fake()->create('x.pdf', 1)], ['Accept' => 'application/json'])->assertForbidden();
        $this->deleteJson("/api/v1/records/sales-document/{$invoice}/files/{$private}", ['confirmation' => 'DELETE'])->assertForbidden();

        // Staff without sales access can't add or remove.
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff]));
        $this->post("/api/v1/records/sales-document/{$invoice}/files", ['file' => UploadedFile::fake()->create('x.pdf', 1)], ['Accept' => 'application/json'])->assertForbidden();
        $this->deleteJson("/api/v1/records/sales-document/{$invoice}/files/{$private}", ['confirmation' => 'DELETE'])->assertForbidden();

        // Removing needs DELETE typed, and only reaches files on that record; it goes to Trash.
        Sanctum::actingAs($staff);
        $this->deleteJson("/api/v1/records/sales-document/{$invoice}/files/{$private}", ['confirmation' => 'delete'])->assertUnprocessable();
        $other = $this->invoice($account);
        $this->deleteJson("/api/v1/records/sales-document/{$other}/files/{$private}", ['confirmation' => 'DELETE'])->assertNotFound();
        $this->deleteJson("/api/v1/records/sales-document/{$invoice}/files/{$private}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->getJson("/api/v1/records/sales-document/{$invoice}/files")->assertJsonCount(1, 'data');
        $trashed = CustomerFile::onlyTrashed()->findOrFail($private);
        $this->assertSame($staff->id, $trashed->deleted_by);
        Storage::disk('local')->assertExists($trashed->storagePath());
    }

    public function test_an_expense_without_a_customer_takes_private_receipts_only(): void
    {
        Storage::fake('local');
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $expense = $this->postJson('/api/v1/expenses', ['category' => 'materials', 'title' => 'Ladder', 'amount_cents' => 9900, 'spent_on' => '2026-12-01'])->assertCreated()->json('data.id');

        $this->post("/api/v1/records/expense/{$expense}/files", ['file' => UploadedFile::fake()->image('receipt.jpg'), 'customer_visible' => '1'], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('customer_visible');
        $this->post("/api/v1/records/expense/{$expense}/files", ['file' => UploadedFile::fake()->image('receipt.jpg')], ['Accept' => 'application/json'])
            ->assertCreated();
        $this->assertNull(CustomerFile::query()->sole()->customer_account_id);
        $this->post("/api/v1/records/expense/{$expense}/files", ['file' => UploadedFile::fake()->create('run.exe', 1)], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->post('/api/v1/records/expense/999999/files', ['file' => UploadedFile::fake()->image('receipt.jpg')], ['Accept' => 'application/json'])->assertNotFound();
    }
}
