<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SalesTaxesAndNumberingTest extends TestCase
{
    use RefreshDatabase;

    private function draft(CustomerAccount $account, array $items, array $extra = []): array
    {
        return ['title' => 'Deck rebuild', 'customer_account_id' => $account->id, 'kind' => 'invoice', 'issue_date' => '2026-12-01', 'items' => $items, ...$extra];
    }

    public function test_lines_take_fractional_quantities_and_their_own_taxes_after_the_discount(): void
    {
        $account = CustomerAccount::factory()->create();
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]));
        $state = ['name' => 'State', 'rate_milli' => 6250];
        $county = ['name' => 'County', 'rate_milli' => 1500];
        $items = [
            ['description' => 'Cedar boards (sq ft)', 'quantity' => 2.5, 'unit_cents' => 1999, 'taxes' => [$state, $county, $state]],
            ['description' => 'Labor', 'quantity' => 1, 'unit_cents' => 10000, 'taxes' => [$state]],
        ];

        $this->postJson('/api/v1/sales/documents', $this->draft($account, [['description' => 'X', 'quantity' => 1.234, 'unit_cents' => 100]]))->assertJsonValidationErrors('items.0.quantity');
        $this->postJson('/api/v1/sales/documents', $this->draft($account, [['description' => 'X', 'quantity' => 0, 'unit_cents' => 100]]))->assertJsonValidationErrors('items.0.quantity');
        $this->postJson('/api/v1/sales/documents', $this->draft($account, $items, ['tax_basis_points' => 800]))->assertJsonValidationErrors('tax_basis_points');

        $id = $this->postJson('/api/v1/sales/documents', $this->draft($account, $items, ['discount_cents' => 998]))->assertCreated()
            ->assertJsonPath('data.subtotal_cents', 14998)
            ->assertJsonPath('data.tax_cents', 945)
            ->assertJsonPath('data.total_cents', 14945)
            ->json('data.id');

        // 2.5 × $19.99 = $49.975, rounded to $49.98. The same tax twice on a line counts once.
        $document = $this->getJson("/api/v1/sales/documents/{$id}")->assertOk()
            ->assertJsonPath('data.items.0.quantity', 2.5)
            ->assertJsonPath('data.items.0.taxes', [$state, $county])
            ->assertJsonPath('data.items.1.quantity', 1);
        $this->assertSame([['name' => 'State', 'rate_milli' => 6250, 'cents' => 875], ['name' => 'County', 'rate_milli' => 1500, 'cents' => 70]], $document->json('data.tax_breakdown'));

        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        Sanctum::actingAs($client);
        $this->getJson("/api/v1/portal/documents/{$id}")->assertOk()->assertJsonPath('data.tax_breakdown.1.name', 'County');
    }

    public function test_a_single_document_tax_rate_still_works_and_shows_as_one_row(): void
    {
        $account = CustomerAccount::factory()->create();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $id = $this->postJson('/api/v1/sales/documents', $this->draft($account, [['description' => 'Repair', 'quantity' => 3, 'unit_cents' => 10000]], ['tax_basis_points' => 825]))
            ->assertCreated()->assertJsonPath('data.tax_cents', 2475)->json('data.id');
        $this->getJson("/api/v1/sales/documents/{$id}")->assertJsonPath('data.tax_breakdown', [['name' => 'Tax', 'rate_milli' => 8250, 'cents' => 2475]]);
    }

    public function test_administrators_set_numbering_and_new_documents_follow_it_without_reusing_a_number(): void
    {
        $account = CustomerAccount::factory()->create();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $line = [['description' => 'Gutter guards', 'quantity' => 1, 'unit_cents' => 5000]];
        $settings = [
            'invoice' => ['prefix' => 'SC-', 'next_number' => 41, 'padding' => 4, 'format' => 'year_number'],
            'estimate' => ['prefix' => 'Q', 'next_number' => 7, 'padding' => 3, 'format' => 'number_mm_yy'],
            'credit_note' => ['prefix' => 'CN-', 'next_number' => 1, 'padding' => 6, 'format' => 'number'],
        ];

        Sanctum::actingAs($sales);
        $this->getJson('/api/v1/sales/settings')->assertOk()->assertJsonPath('data.numbering.invoice.prefix', 'INV-');
        $this->putJson('/api/v1/sales/settings/numbering', ['numbering' => $settings])->assertForbidden();

        Sanctum::actingAs($admin);
        $this->putJson('/api/v1/sales/settings/numbering', ['numbering' => ['invoice' => ['prefix' => '<b>', 'next_number' => 1, 'padding' => 6, 'format' => 'number']]])
            ->assertJsonValidationErrors('numbering.invoice.prefix');
        $this->putJson('/api/v1/sales/settings/numbering', ['numbering' => $settings])->assertOk()
            ->assertJsonPath('data.numbering.invoice.preview', 'SC-'.now()->format('Y').'/0041');

        $this->postJson('/api/v1/sales/documents', $this->draft($account, $line))->assertCreated()->assertJsonPath('data.number', 'SC-2026/0041');
        // A number already used (for example by an imported invoice) is skipped.
        SalesDocument::query()->forceCreate(['customer_account_id' => $account->id, 'created_by' => $admin->id, 'kind' => 'invoice', 'title' => 'Imported',
            'number' => 'SC-2026/0042', 'items' => $line, 'total_cents' => 5000]);
        $this->postJson('/api/v1/sales/documents', $this->draft($account, $line))->assertCreated()->assertJsonPath('data.number', 'SC-2026/0043');
        $estimate = $this->postJson('/api/v1/sales/documents', $this->draft($account, $line, ['kind' => 'estimate']))->assertCreated()
            ->assertJsonPath('data.number', 'Q007-12-26')->json('data.id');

        $this->postJson("/api/v1/sales/documents/{$estimate}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $invoice = $this->postJson("/api/v1/sales/documents/{$estimate}/convert")->assertSuccessful()->json('data.id');
        $this->getJson("/api/v1/sales/documents/{$invoice}")->assertJsonPath('data.number', 'SC-'.now()->format('Y').'/0044');
        $this->getJson('/api/v1/sales/settings')->assertJsonPath('data.numbering.invoice.next_number', 45);
    }

    public function test_administrators_keep_a_list_of_tax_rates_that_sales_staff_can_read(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $sales = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_MANAGE]]);
        $plain = User::factory()->create(['role' => UserRole::Staff]);

        Sanctum::actingAs($sales);
        $this->postJson('/api/v1/sales/settings/taxes', ['name' => 'State', 'rate_milli' => 6250])->assertForbidden();
        Sanctum::actingAs($plain);
        $this->getJson('/api/v1/sales/settings')->assertForbidden();

        Sanctum::actingAs($admin);
        $id = $this->postJson('/api/v1/sales/settings/taxes', ['name' => ' State ', 'rate_milli' => 6250])->assertCreated()->assertJsonPath('data.name', 'State')->json('data.id');
        $this->postJson('/api/v1/sales/settings/taxes', ['name' => 'State', 'rate_milli' => 6250])->assertUnprocessable();
        $this->postJson('/api/v1/sales/settings/taxes', ['name' => 'Too much', 'rate_milli' => 100001])->assertJsonValidationErrors('rate_milli');
        $this->postJson('/api/v1/sales/settings/taxes', ['name' => 'County', 'rate_milli' => 1500])->assertCreated();
        $this->patchJson("/api/v1/sales/settings/taxes/{$id}", ['name' => 'State', 'rate_milli' => 6250, 'archived' => true])->assertOk()->assertJsonPath('data.archived', true);

        Sanctum::actingAs($sales);
        $this->getJson('/api/v1/sales/settings')->assertOk()
            ->assertJsonPath('data.taxes.0.name', 'County')
            ->assertJsonPath('data.taxes.1.archived', true);
    }
}
