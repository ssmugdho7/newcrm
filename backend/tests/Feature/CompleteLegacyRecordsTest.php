<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\ProjectMilestone;
use App\Models\Task;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class CompleteLegacyRecordsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.connections.legacy' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);
        $schema = Schema::connection('legacy');
        $schema->create('tblclients', function (Blueprint $table): void {
            $table->increments('userid');
            $table->integer('active')->default(1);
            foreach (['company', 'website', 'address', 'city', 'state', 'zip'] as $text) {
                $table->string($text)->nullable();
            }
        });
        $schema->create('tblcontacts', function (Blueprint $table): void {
            $table->increments('id');
            $table->integer('userid');
            $table->integer('is_primary')->default(1);
            $table->string('last_login')->nullable();
        });
        $schema->create('tblstaff', function (Blueprint $table): void {
            $table->increments('staffid');
            $table->string('last_login')->nullable();
        });
        $schema->create('tblprojects', function (Blueprint $table): void {
            $table->increments('id');
            $table->integer('status');
            $table->integer('billing_type')->default(1);
            $table->integer('progress_from_tasks')->default(1);
            $table->integer('progress')->default(0);
            foreach (['deadline', 'date_finished', 'project_cost', 'project_rate_per_hour', 'estimated_hours'] as $text) {
                $table->string($text)->nullable();
            }
        });
        $schema->create('tblsi_custom_status', function (Blueprint $table): void {
            $table->integer('id');
            $table->string('relto');
            $table->string('name');
        });
        $schema->create('tblmilestones', function (Blueprint $table): void {
            $table->increments('id');
            $table->text('description')->nullable();
        });
        $schema->create('tbltasks', function (Blueprint $table): void {
            $table->increments('id');
            $table->integer('priority')->default(2);
            $table->integer('milestone')->default(0);
            $table->integer('billable')->default(1);
            $table->string('startdate')->nullable();
            $table->string('hourly_rate')->nullable();
        });
    }

    private function remember(string $source, int $id, string $target, int $newId): void
    {
        DB::table('legacy_records')->insert(['source' => $source, 'source_id' => $id, 'target' => $target, 'target_id' => $newId, 'created_at' => now(), 'updated_at' => now()]);
    }

    public function test_customers_get_what_the_import_left_behind_once(): void
    {
        $bay = CustomerAccount::factory()->create(['billing_address' => "PO Box 9\nTampa, FL 33602"]);
        $ana = CustomerAccount::factory()->create(['billing_address' => "2 Oak St\nMiami, FL 33101"]);
        $first = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $bay->id]);
        $main = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $bay->id, 'last_login_at' => '2026-12-22 10:00:00']);
        $legacy = DB::connection('legacy');
        $legacy->table('tblclients')->insert([
            ['userid' => 1, 'active' => 0, 'company' => 'Bay LLC', 'website' => 'bay.example', 'address' => '1 Bay Rd', 'city' => 'Tampa', 'state' => 'FL', 'zip' => '33602'],
            ['userid' => 2, 'active' => 1, 'company' => '', 'website' => 'not a site', 'address' => '2 Oak St.', 'city' => 'Miami', 'state' => 'FL', 'zip' => '33101'],
        ]);
        $legacy->table('tblcontacts')->insert([['id' => 1, 'userid' => 1, 'is_primary' => 0, 'last_login' => '2026-07-01 09:00:00'], ['id' => 2, 'userid' => 1, 'is_primary' => 1, 'last_login' => '2026-07-02 09:00:00']]);
        $this->remember('clients', 1, 'customer_accounts', $bay->id);
        $this->remember('clients', 2, 'customer_accounts', $ana->id);
        $this->remember('contacts', 1, 'users', $first->id);
        $this->remember('contacts', 2, 'users', $main->id);

        $this->artisan('crm:complete-legacy-records', ['--dry-run' => true])->expectsOutputToContain('nothing was saved')->assertSuccessful();
        $this->assertNull($bay->refresh()->kind);
        $this->artisan('crm:complete-legacy-records')->assertSuccessful();
        $bay->refresh();
        $this->assertSame(['business', 'https://bay.example', "1 Bay Rd\nTampa, FL 33602", $main->id], [$bay->kind, $bay->website, $bay->service_address, $bay->primary_contact_id]);
        $this->assertNotNull($bay->disabled_at);
        $ana->refresh();
        $this->assertSame(['home', null, null, null], [$ana->kind, $ana->website, $ana->service_address, $ana->disabled_at]);
        // 9 AM in New York. A sign-in here is newer and stays.
        $this->assertSame('2026-07-01 13:00:00', $first->refresh()->last_login_at->toDateTimeString());
        $this->assertSame('2026-12-22 10:00:00', $main->refresh()->last_login_at->toDateTimeString());

        // Somebody turns the customer on again. A repeat leaves that alone.
        $bay->forceFill(['disabled_at' => null, 'website' => null])->save();
        $this->artisan('crm:complete-legacy-records')->assertSuccessful();
        $this->assertNull($bay->refresh()->disabled_at);
        $this->assertNull($bay->website);
    }

    public function test_projects_get_their_own_status_dates_and_price_once(): void
    {
        $account = CustomerAccount::factory()->create();
        $make = fn (string $status): Project => Project::factory()->for($account)->create(['status' => $status]);
        // The import took "Drawings Pending" (4) for finished and "Cancelled" for completed.
        [$drawings, $cancelled, $moved] = [$make('completed'), $make('completed'), $make('completed')];
        $legacy = DB::connection('legacy');
        $legacy->table('tblsi_custom_status')->insert([['id' => 4, 'relto' => 'projects', 'name' => 'Estimate Approved / Contract Signed'], ['id' => 18, 'relto' => 'projects', 'name' => 'Cancelled'], ['id' => 13, 'relto' => 'projects', 'name' => 'On Hold']]);
        $legacy->table('tblprojects')->insert([
            ['id' => 1, 'status' => 4, 'progress_from_tasks' => 0, 'progress' => 30, 'deadline' => '2026-12-31', 'project_cost' => '45000.50', 'estimated_hours' => '12.00'],
            ['id' => 2, 'status' => 18, 'progress_from_tasks' => 1, 'progress' => 0, 'deadline' => null, 'project_cost' => '0.00', 'estimated_hours' => null],
            ['id' => 3, 'status' => 13, 'progress_from_tasks' => 1, 'progress' => 0, 'deadline' => null, 'project_cost' => null, 'estimated_hours' => null],
        ]);
        foreach ([$drawings, $cancelled, $moved] as $index => $project) {
            $this->remember('projects', $index + 1, 'projects', $project->id);
        }
        $step = new ProjectMilestone(['name' => 'Framing', 'status' => 'planned', 'client_visible' => true]);
        $step->project_id = $drawings->id;
        $step->save();
        $task = new Task(['name' => 'Order windows', 'status' => 'not_started', 'due_on' => '2026-10-20', 'client_visible' => false]);
        $task->project_id = $drawings->id;
        $task->save();
        $legacy->table('tblmilestones')->insert(['id' => 7, 'description' => '<p>Walls &amp; roof</p>']);
        $legacy->table('tbltasks')->insert(['id' => 5, 'priority' => 4, 'milestone' => 7, 'startdate' => '2026-10-01', 'hourly_rate' => '0.00']);
        $this->remember('milestones', 7, 'project_milestones', $step->id);
        $this->remember('tasks', 5, 'tasks', $task->id);

        $this->artisan('crm:complete-legacy-records')->assertSuccessful();
        $drawings->refresh();
        $this->assertSame(['planning', 'Drawings Pending', '2026-12-31', 4500050, 12.0, 30], [$drawings->status, $drawings->statusName(), $drawings->deadline_on->toDateString(), $drawings->cost_cents, $drawings->estimated_hours, $drawings->progress]);
        $this->assertSame(['cancelled', 'Cancelled', null], [$cancelled->refresh()->status, $cancelled->statusName(), $cancelled->cost_cents]);
        // "On Hold" came over as under way, so somebody finished this one here.
        $this->assertSame(['completed', null], [$moved->refresh()->status, $moved->project_status_id]);
        $task->refresh();
        $this->assertSame(['urgent', '2026-10-01', $step->id, false], [$task->priority, $task->starts_on->toDateString(), $task->project_milestone_id, $task->billable]);
        $this->assertSame('Walls & roof', $step->refresh()->description);

        $drawings->forceFill(['deadline_on' => null])->save();
        $this->artisan('crm:complete-legacy-records')->assertSuccessful();
        $this->assertNull($drawings->refresh()->deadline_on);
    }
}
