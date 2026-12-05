<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class TeamTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_hr_staff_keep_pay_details_with_encrypted_masked_secrets_and_an_audit_trail(): void
    {
        $hr = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::HR_MANAGE], 'name' => 'Hana HR']);
        $crew = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Cal Crew']);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);

        foreach ([$crew, $customer] as $denied) {
            $this->as($denied);
            $this->getJson('/api/v1/team')->assertForbidden();
            $this->getJson("/api/v1/team/{$crew->id}")->assertForbidden();
            $this->postJson("/api/v1/team/{$crew->id}/reveal", ['field' => 'tax_id'])->assertForbidden();
        }

        $this->as($hr);
        $this->getJson("/api/v1/team/{$customer->id}")->assertNotFound();
        $details = ['employment_type' => 'employee', 'pay_type' => 'hourly', 'pay_rate_cents' => 3250, 'job_title' => 'Lead carpenter',
            'address' => '9 Dock Rd, Tampa', 'bank_name' => 'Harbor Bank', 'tax_id' => '123-45-6789', 'bank_routing' => '063100277', 'bank_account' => '000123456789'];
        $this->putJson("/api/v1/team/{$crew->id}", ['tax_id' => '=cmd()'] + $details)->assertUnprocessable()->assertJsonValidationErrors('tax_id');
        $this->putJson("/api/v1/team/{$crew->id}", $details)->assertOk()
            ->assertJsonPath('data.record.tax_id', '•••• 6789')->assertJsonPath('data.record.bank_account', '•••• 6789')->assertJsonPath('data.record.revision', 1);

        $row = DB::table('employee_records')->where('user_id', $crew->id)->first();
        foreach (['tax_id' => '123-45-6789', 'bank_account' => '000123456789', 'address' => '9 Dock Rd'] as $column => $plain) {
            $this->assertStringNotContainsString($plain, (string) $row->{$column}, "{$column} is encrypted at rest");
        }

        // A blank secret keeps the stored value; "clear" removes it; a stale revision is refused.
        $this->putJson("/api/v1/team/{$crew->id}", ['revision' => 1, 'tax_id' => '', 'clear' => ['bank_routing']] + array_diff_key($details, ['tax_id' => 1]))->assertOk()
            ->assertJsonPath('data.record.tax_id', '•••• 6789')->assertJsonPath('data.record.bank_routing', null);
        $this->putJson("/api/v1/team/{$crew->id}", ['revision' => 1] + $details)->assertConflict();

        $this->postJson("/api/v1/team/{$crew->id}/reveal", ['field' => 'bank_account'])->assertOk()->assertJsonPath('data.value', '000123456789');
        $this->postJson("/api/v1/team/{$crew->id}/reveal", ['field' => 'bank_routing'])->assertUnprocessable();
        $this->postJson("/api/v1/team/{$crew->id}/reveal", ['field' => 'address'])->assertUnprocessable();
        $this->getJson("/api/v1/team/{$crew->id}")->assertJsonPath('data.record.reveals.0.by', 'Hana HR')->assertJsonPath('data.record.reveals.0.field', 'bank_account')
            ->assertJsonMissingPath('data.record.reveals.1');
    }

    public function test_payroll_hours_come_from_the_timesheet_and_export_as_csv(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-16 15:00:00', 'America/New_York'));
        $admin = User::factory()->create(['role' => UserRole::Admin, 'name' => 'Avery Admin']);
        $crew = User::factory()->create(['role' => UserRole::Staff, 'name' => '=Cal Crew']);
        $project = Project::factory()->create(['customer_account_id' => CustomerAccount::factory()->create()->id]);
        $task = new Task(['name' => 'Framing', 'status' => 'in_progress']);
        $task->project_id = $project->id;
        $task->save();
        foreach ([['2026-12-08 08:00', 240], ['2026-12-10 08:00', 270], ['2026-12-20 08:00', 60]] as [$start, $minutes]) {
            DB::table('time_entries')->insert(['task_id' => $task->id, 'project_id' => $project->id, 'user_id' => $crew->id, 'started_at' => CarbonImmutable::parse($start, 'America/New_York')->utc(),
                'ended_at' => CarbonImmutable::parse($start, 'America/New_York')->addMinutes($minutes)->utc(), 'minutes' => $minutes, 'created_at' => now(), 'updated_at' => now()]);
        }
        $this->as($admin);
        $this->putJson("/api/v1/team/{$crew->id}", ['employment_type' => 'contractor', 'pay_type' => 'hourly', 'pay_rate_cents' => 4000])->assertOk();

        $rows = $this->getJson('/api/v1/team')->assertOk()->assertJsonPath('period.from', '2026-12-07')->assertJsonPath('period.to', '2026-12-20')->json('data');
        $row = collect($rows)->firstWhere('id', $crew->id);
        $this->assertSame([570, 38000], [$row['minutes'], $row['estimated_gross_cents']]);
        $this->assertNull(collect($rows)->firstWhere('id', $admin->id)['estimated_gross_cents']);
        $this->assertSame(240, collect($this->getJson('/api/v1/team?from=2026-12-01&to=2026-12-09')->json('data'))->firstWhere('id', $crew->id)['minutes']);
        $this->getJson('/api/v1/team?from=2026-01-01&to=2026-12-31')->assertUnprocessable();

        $csv = $this->get('/api/v1/team/export?from=2026-12-07&to=2026-12-20')->assertOk()->streamedContent();
        $this->assertStringContainsString("\"'=Cal Crew\"", $csv, 'formula-looking cells are neutralised');
        $this->assertStringContainsString(',9.50,380.00', $csv);
    }
}
