<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PublicDocumentLinkTest extends TestCase
{
    use RefreshDatabase;

    private function document(string $status, array $extra = []): SalesDocument
    {
        $document = new SalesDocument;
        $document->forceFill($extra + [
            'customer_account_id' => CustomerAccount::factory()->create()->id,
            'created_by' => User::factory()->create(['role' => UserRole::Admin])->id,
            'kind' => 'invoice', 'status' => $status, 'title' => 'Roof', 'revision' => 1,
            'items' => [['description' => 'Work', 'quantity' => 1, 'unit_cents' => 1000]], 'total_cents' => 1000, 'subtotal_cents' => 1000,
        ])->save();

        return $document->refresh();
    }

    public function test_new_documents_get_a_secret_link_and_only_the_right_hash_opens_it(): void
    {
        $invoice = $this->document('published');
        $this->assertSame(32, strlen($invoice->public_hash));

        $this->getJson("/api/v1/public/documents/invoice/{$invoice->id}/{$invoice->public_hash}")
            ->assertOk()->assertJsonPath('data.items.0.unit_cents', 1000)->assertJsonMissingPath('data.public_path')->assertJsonMissingPath('data.recurrence');
        $this->getJson("/api/v1/public/documents/invoice/{$invoice->id}/".str_repeat('a', 32))->assertNotFound();
        $this->getJson("/api/v1/public/documents/estimate/{$invoice->id}/{$invoice->public_hash}")->assertNotFound();
    }

    public function test_drafts_are_never_public_and_legacy_hashes_keep_working(): void
    {
        $draft = $this->document('draft');
        $this->getJson("/api/v1/public/documents/invoice/{$draft->id}/{$draft->public_hash}")->assertNotFound();

        $legacy = $this->document('void', ['public_hash' => 'f3b1c0ffee1234567890abcdef123456', 'number' => 'INV-000042']);
        $this->getJson("/api/v1/public/documents/invoice/{$legacy->id}/f3b1c0ffee1234567890abcdef123456")
            ->assertOk()->assertJsonPath('data.number', 'INV-000042')->assertJsonPath('data.status', 'void');
    }

    public function test_staff_see_the_customer_link_on_published_documents(): void
    {
        $invoice = $this->document('published');
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->withToken($admin->createToken('t')->plainTextToken)
            ->getJson('/api/v1/sales/documents/'.$invoice->id)
            ->assertOk()->assertJsonPath('data.public_path', "/invoice/{$invoice->id}/{$invoice->public_hash}");
    }
}
