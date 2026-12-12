<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RecordActivityTest extends TestCase
{
    use RefreshDatabase;

    private function history(string $type, int $id)
    {
        return $this->getJson("/api/v1/record-activity?record_type={$type}&record_id={$id}");
    }

    /** @return list<string> newest first */
    private function summaries(string $type, int $id): array
    {
        return $this->history($type, $id)->assertOk()->json('data.*.summary');
    }

    public function test_lead_history_records_who_did_what_and_follows_lead_access(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff]);
        Sanctum::actingAs($owner);
        $id = $this->postJson('/api/v1/leads', ['name' => 'Harbor deck', 'status' => 'new', 'source' => 'website'])->assertCreated()->json('data.id');
        $this->patchJson("/api/v1/leads/{$id}", ['status' => 'contacted'])->assertOk();
        $this->patchJson("/api/v1/leads/{$id}", ['name' => 'Harbor deck and stairs'])->assertOk();
        $this->history('lead', $id)->assertOk()
            ->assertJsonPath('data.0.summary', 'Changed the status from New to Contacted')->assertJsonPath('data.0.actor', $owner->name)
            ->assertJsonPath('data.1.summary', 'Created the lead')->assertJsonCount(2, 'data');

        // Nobody signed in: a web form, the Facebook webhook or the mail reader.
        $this->app['auth']->forgetGuards();
        $incoming = Lead::factory()->create(['source' => 'referral']);
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->history('lead', $incoming->id)->assertJsonPath('data.0.summary', 'Lead came in from Referral')->assertJsonPath('data.0.actor', 'Automatic');

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff]));
        $this->history('lead', $id)->assertNotFound();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::LEADS_VIEW_ALL]]));
        $this->history('lead', $id)->assertOk();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()]));
        $this->history('lead', $id)->assertForbidden();

        $admin = User::factory()->create(['role' => UserRole::Admin]);
        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/leads/{$id}/conversion", ['name' => 'Harbor Household'])->assertCreated();
        $this->assertSame(['Changed the status from Contacted to Won', 'Converted the lead to customer Harbor Household'], array_slice($this->summaries('lead', $id), 0, 2));
    }

    public function test_sales_documents_keep_a_history_that_needs_sales_access(): void
    {
        $account = CustomerAccount::factory()->create();
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        Sanctum::actingAs($admin);
        $estimate = $this->postJson('/api/v1/sales/documents', ['title' => 'Patio', 'customer_account_id' => $account->id, 'kind' => 'estimate',
            'items' => [['description' => 'Pavers', 'quantity' => 1, 'unit_cents' => 50000]]])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$estimate}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $invoice = $this->postJson("/api/v1/sales/documents/{$estimate}/convert")->assertCreated()->json('data');
        $this->postJson("/api/v1/sales/documents/{$invoice['id']}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $payment = $this->postJson("/api/v1/sales/documents/{$invoice['id']}/payments", ['amount_cents' => 20000, 'paid_on' => now()->toDateString(), 'method' => 'check'])
            ->assertCreated()->json('data.id');
        $this->deleteJson("/api/v1/sales/payments/{$payment}")->assertNoContent();

        $this->assertSame(['Made invoice '.$invoice['number'].' from this estimate', 'Published the estimate', 'Created the estimate as a draft'], $this->summaries('estimate', $estimate));
        $this->assertSame([
            'Removed a payment of $200.00 (moved to Trash)', 'Recorded a payment of $200.00 (check)', 'Published the invoice',
            'Created this invoice from estimate '.$this->getJson("/api/v1/sales/documents/{$estimate}")->json('data.number'),
        ], $this->summaries('invoice', $invoice['id']));
        $this->history('invoice', $estimate)->assertNotFound();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::SALES_VIEW]]));
        $this->history('estimate', $estimate)->assertOk()->assertJsonPath('data.0.actor', $admin->name);
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff]));
        $this->history('estimate', $estimate)->assertForbidden();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]));
        $this->history('estimate', $estimate)->assertForbidden();
    }
}
