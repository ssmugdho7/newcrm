<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PaymentScheduleTest extends TestCase
{
    use RefreshDatabase;

    private function draft(CustomerAccount $account, array $schedule, string $kind = 'invoice'): array
    {
        return [
            'title' => 'Kitchen remodel', 'customer_account_id' => $account->id, 'kind' => $kind, 'issue_date' => '2026-12-01',
            'items' => [['description' => 'Remodel', 'quantity' => 1, 'unit_cents' => 1000001]],
            'schedule' => $schedule,
        ];
    }

    public function test_instalments_split_the_total_and_payments_cover_them_in_order(): void
    {
        Carbon::setTestNow('2026-12-20');
        $account = CustomerAccount::factory()->create();
        $client = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $plan = [
            ['label' => 'Deposit', 'percent_bp' => 3333, 'due_days' => 0],
            ['label' => 'Cabinets installed', 'percent_bp' => 3333, 'due_days' => 14],
            ['label' => 'Balance on completion', 'percent_bp' => 3334, 'due_days' => null],
        ];

        $this->postJson('/api/v1/sales/documents', $this->draft($account, [['label' => 'Half', 'percent_bp' => 5000], ['label' => 'Rest', 'percent_bp' => 4000]]))
            ->assertJsonValidationErrors('schedule');
        $this->postJson('/api/v1/sales/documents', $this->draft($account, [['label' => 'All', 'percent_bp' => 10000]]))
            ->assertJsonValidationErrors('schedule');
        $id = $this->postJson('/api/v1/sales/documents', $this->draft($account, $plan))->assertCreated()->json('data.id');
        $url = "/api/v1/sales/documents/{$id}";
        $this->postJson("{$url}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

        $schedule = $this->getJson($url)->assertOk()->json('data.schedule');
        $this->assertSame([333300, 333300, 333401], array_column($schedule, 'amount_cents'));
        $this->assertSame(['2026-12-01', '2026-12-15', null], array_column($schedule, 'due_date'));
        // Deposit and the 14-day stage have both passed with nothing paid.
        $this->assertSame(['overdue', 'overdue', 'unpaid'], array_column($schedule, 'status'));
        $this->getJson($url)->assertJsonPath('data.payment_status', 'overdue');

        $this->postJson("{$url}/payments", ['amount_cents' => 400000, 'paid_on' => '2026-12-19', 'method' => 'check'])->assertCreated();
        $schedule = $this->getJson($url)->json('data.schedule');
        $this->assertSame([333300, 66700, 0], array_column($schedule, 'paid_cents'));
        $this->assertSame(['paid', 'overdue', 'unpaid'], array_column($schedule, 'status'));

        $this->postJson("{$url}/payments", ['amount_cents' => 266600, 'paid_on' => '2026-12-20', 'method' => 'check'])->assertCreated();
        $this->getJson($url)->assertJsonPath('data.payment_status', 'partial')->assertJsonPath('data.schedule.2.status', 'unpaid');

        // The customer sees the same plan.
        Sanctum::actingAs($client);
        $this->getJson("/api/v1/portal/documents/{$id}")->assertOk()->assertJsonPath('data.schedule.2.label', 'Balance on completion');
    }

    public function test_an_estimate_schedule_carries_over_to_its_invoice_and_credit_notes_have_none(): void
    {
        $account = CustomerAccount::factory()->create();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $plan = [['label' => 'Deposit', 'percent_bp' => 5000, 'due_days' => 0], ['label' => 'Balance', 'percent_bp' => 5000, 'due_days' => 30]];
        $id = $this->postJson('/api/v1/sales/documents', $this->draft($account, $plan, 'estimate'))->assertCreated()->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $invoice = $this->postJson("/api/v1/sales/documents/{$id}/convert")->assertCreated()->json('data.id');
        $this->getJson("/api/v1/sales/documents/{$invoice}")->assertJsonPath('data.schedule.1.label', 'Balance')->assertJsonPath('data.schedule.1.percent_bp', 5000);

        $credit = $this->postJson('/api/v1/sales/documents', $this->draft($account, $plan, 'credit_note'))->assertCreated()->json('data.id');
        $this->getJson("/api/v1/sales/documents/{$credit}")->assertJsonMissingPath('data.schedule');
    }

    public function test_a_fixed_down_payment_comes_off_the_top_and_shows_what_is_due_now(): void
    {
        Carbon::setTestNow('2026-12-05');
        $account = CustomerAccount::factory()->create();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $down = ['label' => 'Down payment', 'amount_cents' => 250000, 'due_days' => 0];

        $this->postJson('/api/v1/sales/documents', $this->draft($account, [['label' => 'Too much', 'amount_cents' => 2000000, 'due_days' => 0], ['label' => 'Rest', 'percent_bp' => 10000]]))
            ->assertJsonValidationErrors('schedule');
        $this->postJson('/api/v1/sales/documents', $this->draft($account, [$down, ['label' => 'Rest', 'amount_cents' => 100]]))
            ->assertJsonValidationErrors(['schedule' => 'add up to the total']);
        $this->postJson('/api/v1/sales/documents', $this->draft($account, [$down, ['label' => 'Rest', 'percent_bp' => 6000]]))
            ->assertJsonValidationErrors(['schedule' => 'after the fixed amounts']);
        $this->postJson('/api/v1/sales/documents', $this->draft($account, [['label' => 'No share']]))->assertJsonValidationErrors('schedule');

        $plan = [$down, ['label' => 'Halfway', 'percent_bp' => 5000, 'due_days' => 30], ['label' => 'Completion', 'percent_bp' => 5000, 'due_days' => null]];
        $id = $this->postJson('/api/v1/sales/documents', $this->draft($account, $plan) + ['adjustment_cents' => -1])->assertCreated()
            ->assertJsonPath('data.adjustment_cents', -1)->assertJsonPath('data.total_cents', 1000000)->json('data.id');
        $url = "/api/v1/sales/documents/{$id}";
        $this->postJson("{$url}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();

        $data = $this->getJson($url)->assertOk()->json('data');
        $this->assertSame([250000, 375000, 375000], array_column($data['schedule'], 'amount_cents'));
        $this->assertSame([null, 5000, 5000], array_column($data['schedule'], 'percent_bp'));
        $this->assertSame(250000, $data['schedule'][0]['fixed_cents']);
        $this->assertSame(250000, $data['due_now_cents'], 'only the down payment is due today');

        $this->postJson("{$url}/payments", ['amount_cents' => 250000, 'paid_on' => '2026-12-05', 'method' => 'check'])->assertCreated();
        $this->getJson($url)->assertJsonPath('data.due_now_cents', 0)->assertJsonPath('data.schedule.0.status', 'paid');
        Carbon::setTestNow('2027-01-02');
        $this->getJson($url)->assertJsonPath('data.due_now_cents', 375000);

        $pdf = $this->get("{$url}/pdf")->assertOk();
        $this->assertStringStartsWith('%PDF', (string) $pdf->getContent());
    }

    public function test_the_adjustment_is_added_after_tax_and_cannot_make_the_total_negative(): void
    {
        $account = CustomerAccount::factory()->create();
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $base = ['title' => 'Repair', 'customer_account_id' => $account->id, 'kind' => 'estimate', 'tax_basis_points' => 700,
            'items' => [['description' => 'Repair', 'quantity' => 1, 'unit_cents' => 10000]]];

        $this->postJson('/api/v1/sales/documents', $base + ['adjustment_cents' => -20000])->assertJsonValidationErrors('adjustment_cents');
        $id = $this->postJson('/api/v1/sales/documents', $base + ['adjustment_cents' => 50])->assertCreated()
            ->assertJsonPath('data.tax_cents', 700)->assertJsonPath('data.total_cents', 10750)->json('data.id');
        $this->postJson("/api/v1/sales/documents/{$id}/transition", ['action' => 'publish', 'revision' => 1])->assertOk();
        $invoice = $this->postJson("/api/v1/sales/documents/{$id}/convert")->assertCreated()->json('data.id');
        $this->getJson("/api/v1/sales/documents/{$invoice}")->assertJsonPath('data.adjustment_cents', 50)->assertJsonPath('data.total_cents', 10750);
    }
}
