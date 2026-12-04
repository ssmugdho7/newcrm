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

    public function test_customer_visibility_and_immutable_published_totals(): void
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
        $this->patchJson($staff, $draft + ['revision' => 3])->assertConflict();
        $this->deleteJson($staff, ['confirmation' => 'DELETE', 'revision' => 3])->assertConflict();

        $this->authenticate($other);
        $this->getJson($portal)->assertNotFound();
        $this->getJson('/api/v1/portal/documents')->assertOk()->assertJsonCount(0, 'data');
        $this->authenticate($client);
        $this->getJson($portal)->assertOk()->assertJsonPath('data.items.0.unit_cents', 1299);
        $this->getJson('/api/v1/portal/documents')->assertOk()->assertJsonCount(1, 'data');

        $this->authenticate($admin);
        $this->postJson($staff.'/transition', ['action' => 'void', 'revision' => 3])->assertOk()->assertJsonPath('data.status', 'void');
        $this->authenticate($client);
        $this->getJson($portal)->assertOk()->assertJsonPath('data.status', 'void');
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
