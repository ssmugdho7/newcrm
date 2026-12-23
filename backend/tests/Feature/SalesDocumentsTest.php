<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SalesDocumentsTest extends TestCase
{
    use RefreshDatabase;

    public function test_customer_visibility_and_changes_after_sending(): void
    {
        $account = CustomerAccount::factory()->create();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $other = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()]);
        $this->authenticate($admin);
        $draft = [
            'title' => 'Patio estimate', 'customer_account_id' => $account->id, 'kind' => 'estimate',
            'items' => [['description' => 'Material', 'quantity' => 3, 'unit_cents' => 1299]],
        ];
        $id = $this->postJson('/api/v1/sales/documents', $draft + ['total_cents' => 1])
            ->assertCreated()->assertJsonPath('data.total_cents', 3897)->json('data.id');
        $staff = '/api/v1/sales/documents/'.$id;
        $portal = '/api/v1/portal/documents/'.$id;

        $this->authenticate($client);
        $this->getJson($portal)->assertNotFound();
        $this->postJson('/api/v1/sales/documents', $draft)->assertForbidden();

        $this->authenticate($admin);
        $this->patchJson($staff, $draft + ['revision' => 1])->assertOk()->assertJsonPath('data.revision', 2);
        $this->postJson($staff.'/transition', ['action' => 'publish', 'revision' => 1])->assertConflict();
        $this->postJson($staff.'/transition', ['action' => 'publish', 'revision' => 2])
            ->assertOk()->assertJsonPath('data.status', 'published');
        $this->deleteJson($staff, ['confirmation' => 'DELETE', 'revision' => 3])->assertConflict();
        // Like the legacy CRM, a sent document can still be corrected, and the history says so.
        $changed = ['items' => [['description' => 'Material', 'quantity' => 3, 'unit_cents' => 1500]]] + $draft;
        $this->patchJson($staff, $changed + ['revision' => 2])->assertConflict();
        $this->patchJson($staff, $changed + ['revision' => 3])->assertOk()->assertJsonPath('data.status', 'published')->assertJsonPath('data.total_cents', 4500);
        $this->assertDatabaseHas('record_activities', ['action' => 'edited', 'summary' => 'Changed the estimate after it was sent (total $38.97 to $45.00)']);

        $this->authenticate($other);
        $this->getJson($portal)->assertNotFound();
        $this->getJson('/api/v1/portal/documents')->assertOk()->assertJsonCount(0, 'data');
        $this->authenticate($client);
        $this->getJson($portal)->assertOk()->assertJsonPath('data.items.0.unit_cents', 1500);
        $this->getJson('/api/v1/portal/documents')->assertOk()->assertJsonCount(1, 'data');

        $this->authenticate($admin);
        $this->postJson($staff.'/transition', ['action' => 'void', 'revision' => 4])->assertOk()->assertJsonPath('data.status', 'void');
        $this->patchJson($staff, $draft + ['revision' => 5])->assertConflict();
        $this->authenticate($client);
        $this->getJson($portal)->assertOk()->assertJsonPath('data.status', 'void');
    }

    public function test_a_percentage_discount_follows_the_lines_and_is_kept_on_copies(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $account = CustomerAccount::factory()->create();
        $this->authenticate($admin);
        $draft = ['title' => 'Deck', 'customer_account_id' => $account->id, 'kind' => 'estimate', 'tax_basis_points' => 800,
            'items' => [['description' => 'Boards', 'quantity' => 1, 'unit_cents' => 10001]]];

        $this->postJson('/api/v1/sales/documents', $draft + ['discount_percent_bp' => 10001])->assertUnprocessable()->assertJsonValidationErrors('discount_percent_bp');
        // 12.5% of $100.01 is $12.50 (rounded half up); tax applies after the discount.
        $id = $this->postJson('/api/v1/sales/documents', $draft + ['discount_percent_bp' => 1250, 'discount_cents' => 99999])->assertCreated()
            ->assertJsonPath('data.discount_percent_bp', 1250)->assertJsonPath('data.discount_cents', 1250)
            ->assertJsonPath('data.tax_cents', 700)->assertJsonPath('data.total_cents', 9451)->json('data.id');

        // Changing the lines works the percentage out again.
        $draft['items'][] = ['description' => 'Rail', 'quantity' => 2, 'unit_cents' => 4999];
        $this->patchJson("/api/v1/sales/documents/{$id}", $draft + ['revision' => 1, 'discount_percent_bp' => 1250])->assertOk()
            ->assertJsonPath('data.subtotal_cents', 19999)->assertJsonPath('data.discount_cents', 2500);
        // Back to a fixed amount.
        $this->patchJson("/api/v1/sales/documents/{$id}", $draft + ['revision' => 2, 'discount_cents' => 500])->assertOk()
            ->assertJsonPath('data.discount_percent_bp', null)->assertJsonPath('data.discount_cents', 500);
        $this->patchJson("/api/v1/sales/documents/{$id}", $draft + ['revision' => 3, 'discount_percent_bp' => 5000])->assertOk();

        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 4])->assertOk();
        $invoice = $this->postJson("/api/v1/sales/documents/{$id}/convert")->assertCreated()->json('data');
        $this->assertSame(5000, $invoice['discount_percent_bp']);
        $this->assertSame(10000, $invoice['discount_cents']);
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
