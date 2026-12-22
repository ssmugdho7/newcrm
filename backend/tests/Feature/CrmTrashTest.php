<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\SalesDocument;
use App\Models\TaskComment;
use App\Models\TimeEntry;
use App\Models\User;
use App\Support\HasCrmTrash;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CrmTrashTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_trash_and_restore_a_lead_with_its_original_details(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $lead = Lead::factory()->create(['created_by' => $admin->id, 'status' => 'qualified']);
        $lead->assignees()->attach([$admin->id, $staff->id]);
        $this->withToken($admin->createToken('trash-test')->plainTextToken);

        foreach (['delete', ' DELETE ', 'Delete', '', ['DELETE']] as $incorrect) {
            $this->deleteJson("/api/v1/leads/{$lead->id}", ['confirmation' => $incorrect])
                ->assertUnprocessable()->assertJsonValidationErrors('confirmation');
        }
        $this->assertNotSoftDeleted($lead);
        $this->deleteJson("/api/v1/leads/{$lead->id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSoftDeleted($lead);
        $this->getJson('/api/v1/leads')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.metrics.leads', 0);
        $this->getJson('/api/v1/trash')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', $lead->name)
            ->assertJsonPath('data.0.deleted_by', $admin->name);

        $this->postJson("/api/v1/trash/lead/{$lead->id}/restore")->assertNoContent();
        $this->assertNotSoftDeleted($lead);
        $this->getJson('/api/v1/trash')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/leads')->assertOk()->assertJsonPath('data.0.status', 'qualified')
            ->assertJsonCount(2, 'data.0.assignees');
        $this->postJson("/api/v1/trash/lead/{$lead->id}/restore")->assertNotFound();
    }

    public function test_staff_cannot_delete_or_restore_even_their_own_lead(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $lead = Lead::factory()->create(['created_by' => $staff->id]);
        $this->withToken($staff->createToken('trash-test')->plainTextToken);
        $this->deleteJson("/api/v1/leads/{$lead->id}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->getJson('/api/v1/trash')->assertForbidden();
        $this->postJson("/api/v1/trash/lead/{$lead->id}/restore")->assertForbidden();
        $this->assertNotSoftDeleted($lead);
    }

    public function test_a_removed_payment_can_be_restored_while_the_invoice_has_room(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->withToken($admin->createToken('trash-test')->plainTextToken);
        $invoice = $this->postJson('/api/v1/sales/documents', ['title' => 'Roof', 'customer_account_id' => CustomerAccount::factory()->create()->id, 'kind' => 'invoice',
            'items' => [['description' => 'Shingles', 'quantity' => 1, 'unit_cents' => 100000]]])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$invoice}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $pay = fn (int $cents): int => $this->postJson("/api/v1/sales/documents/{$invoice}/payments", ['amount_cents' => $cents, 'paid_on' => '2026-12-01', 'method' => 'check'])->assertCreated()->json('data.id');
        $paid = fn (): int => SalesDocument::query()->findOrFail($invoice)->paid_cents;

        $payment = $pay(60000);
        $this->deleteJson("/api/v1/sales/payments/{$payment}")->assertNoContent();
        $this->assertSame(0, $paid());
        $this->getJson('/api/v1/trash?type=payment')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', '$600.00 for invoice '.SalesDocument::query()->findOrFail($invoice)->number());
        $this->postJson("/api/v1/trash/payment/{$payment}/restore")->assertNoContent();
        $this->assertSame(60000, $paid());

        // Once another payment took its place, restoring it would pay the invoice twice.
        $this->deleteJson("/api/v1/sales/payments/{$payment}")->assertNoContent();
        $pay(100000);
        $this->postJson("/api/v1/trash/payment/{$payment}/restore")->assertUnprocessable()->assertJsonValidationErrors('record');
        $this->assertSame(100000, $paid());
        $this->assertSoftDeleted('sales_payments', ['id' => $payment]);
    }

    public function test_restoring_an_applied_credit_takes_it_from_the_credit_note_again(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->withToken($admin->createToken('trash-test')->plainTextToken);
        $account = CustomerAccount::factory()->create()->id;
        $make = function (string $kind, int $cents) use ($account): int {
            $id = $this->postJson('/api/v1/sales/documents', ['title' => 'Roof', 'customer_account_id' => $account, 'kind' => $kind,
                'items' => [['description' => 'Shingles', 'quantity' => 1, 'unit_cents' => $cents]]])->assertCreated()->json('data.id');
            $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

            return $id;
        };
        [$invoice, $credit] = [$make('invoice', 50000), $make('credit_note', 20000)];
        $payment = $this->postJson("/api/v1/sales/documents/{$credit}/apply-credit", ['invoice_id' => $invoice, 'amount_cents' => 20000])->assertCreated()->json('data.id');
        $this->deleteJson("/api/v1/sales/payments/{$payment}")->assertNoContent();
        $this->postJson("/api/v1/trash/payment/{$payment}/restore")->assertNoContent();
        $this->assertSame([20000, 20000], [SalesDocument::query()->findOrFail($invoice)->paid_cents, SalesDocument::query()->findOrFail($credit)->paid_cents]);
    }

    public function test_every_record_that_goes_to_trash_can_be_listed_there(): void
    {
        $this->withToken(User::factory()->create(['role' => UserRole::Admin])->createToken('trash-test')->plainTextToken);
        foreach (array_keys(config('crm_trash.types')) as $type) {
            $this->getJson("/api/v1/trash?type={$type}")->assertOk()->assertJsonCount(0, 'data');
        }
        $listed = array_column(config('crm_trash.types'), 'model');
        // Task comments and time entries are taken off for good as far as the pages say, so they have no Trash list.
        $unlisted = [TaskComment::class, TimeEntry::class];
        foreach (glob(app_path('Models/*.php')) as $file) {
            $model = 'App\\Models\\'.basename($file, '.php');
            if (in_array(HasCrmTrash::class, class_uses($model), true) && ! in_array($model, $unlisted, true)) {
                $this->assertContains($model, $listed, "{$model} goes to Trash but can't be restored from it.");
            }
        }
    }
}
