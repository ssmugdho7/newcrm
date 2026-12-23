<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\ChecklistTemplate;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\Lead;
use App\Models\Project;
use App\Models\ProjectMilestone;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\User;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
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
            foreach (['status', 'is_public', 'rel_id'] as $name) {
                $table->integer($name)->nullable();
            }
            $table->string('rel_type')->nullable();
            $table->string('datefinished')->nullable();
        });
        $schema->create('tblleads', function (Blueprint $table): void {
            $table->increments('id');
            $table->string('dateassigned')->nullable();
        });
        $schema->create('tblnotes', function (Blueprint $table): void {
            $table->increments('id');
            $table->string('rel_type');
            $table->string('date_contacted')->nullable();
        });
        $schema->create('tblcustomfields', function (Blueprint $table): void {
            $table->increments('id');
            $table->string('fieldto');
            $table->string('name');
            $table->string('type');
            $table->text('options')->nullable();
            $table->integer('field_order')->default(0);
            $table->integer('active')->default(1);
        });
        $schema->create('tbltask_checklist_items', function (Blueprint $table): void {
            $table->increments('id');
            $table->integer('assigned')->nullable();
        });
        $schema->create('tbltasks_checklist_templates', function (Blueprint $table): void {
            $table->increments('id');
            $table->text('description')->nullable();
        });
        $schema->create('tblfiles', function (Blueprint $table): void {
            $table->increments('id');
            $table->integer('rel_id');
            $table->string('rel_type');
            $table->string('file_name');
            $table->integer('staffid')->nullable();
            $table->string('dateadded')->nullable();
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

    public function test_leads_and_tasks_get_their_fields_links_people_and_files_once(): void
    {
        Storage::fake('local');
        $legacy = DB::connection('legacy');
        $staff = User::factory()->create(['role' => UserRole::Admin]);
        $this->remember('staff', 3, 'users', $staff->id);
        $lead = Lead::factory()->create(['last_contacted_at' => null]);
        $lead->forceFill(['custom_fields' => ['APN' => '30-1234', 'Work wanted' => 'Roof, Doors', 'From a web form' => 'Yes']])->save();
        $this->remember('leads', 1, 'leads', $lead->id);
        $legacy->table('tblleads')->insert(['id' => 1, 'dateassigned' => '2026-07-01 09:00:00']);
        $legacy->table('tblcustomfields')->insert([['fieldto' => 'leads', 'name' => 'APN', 'type' => 'input', 'options' => null], ['fieldto' => 'leads', 'name' => 'Work wanted', 'type' => 'checkbox', 'options' => 'Roof, Doors,Windows'], ['fieldto' => 'leads', 'name' => 'Never used', 'type' => 'input', 'options' => null]]);
        $note = $lead->notes()->create(['body' => 'Called']);
        $this->remember('notes', 4, 'lead_notes', $note->id);
        $legacy->table('tblnotes')->insert(['id' => 4, 'rel_type' => 'lead', 'date_contacted' => '2026-07-02 10:00:00']);

        $expense = new Expense;
        $expense->forceFill(['title' => 'Crane', 'amount_cents' => 100, 'spent_on' => '2026-07-01', 'category' => 'equipment', 'recorded_by' => $staff->id])->save();
        $this->remember('expenses', 8, 'expenses', $expense->id);
        $task = new Task;
        $task->forceFill(['name' => 'Return the crane', 'status' => 'review', 'client_visible' => false, 'description' => "Before noon\n\nFrom the legacy CRM: this task was about expense #8."])->save();
        $done = new Task;
        $done->forceFill(['name' => 'Pay', 'status' => 'completed', 'client_visible' => false])->save();
        Task::query()->whereKey($done->id)->toBase()->update(['completed_at' => null]);
        $legacy->table('tbltasks')->insert([['id' => 5, 'status' => 3, 'is_public' => 1, 'rel_type' => 'expense', 'rel_id' => 8, 'startdate' => '2026-07-01', 'datefinished' => null], ['id' => 6, 'status' => 5, 'is_public' => 0, 'rel_type' => null, 'rel_id' => null, 'startdate' => '2026-07-01', 'datefinished' => '2026-07-03 12:00:00']]);
        $this->remember('tasks', 5, 'tasks', $task->id);
        $this->remember('tasks', 6, 'tasks', $done->id);
        $item = new TaskChecklistItem;
        $item->forceFill(['task_id' => $task->id, 'body' => 'Fuel', 'position' => 1, 'created_by' => $staff->id])->save();
        $this->remember('task_checklist_items', 2, 'task_checklist_items', $item->id);
        $legacy->table('tbltask_checklist_items')->insert(['id' => 2, 'assigned' => 3]);
        $legacy->table('tbltasks_checklist_templates')->insert([['description' => 'Take photos'], ['description' => 'Take  photos']]);

        $uploads = sys_get_temp_dir().'/legacy-'.uniqid();
        mkdir("{$uploads}/leads/1", 0777, true);
        file_put_contents("{$uploads}/leads/1/plan.pdf", 'plan');
        $file = (new CustomerFile(['name' => 'photo.jpg', 'blob_id' => 'b-1', 'size' => 5, 'uploaded_by' => $staff->id, 'customer_visible' => false, 'customer_upload' => false]));
        $file->save();
        $this->remember('files', 10, 'customer_files', $file->id);
        $legacy->table('tblfiles')->insert([['id' => 10, 'rel_id' => 5, 'rel_type' => 'task', 'file_name' => 'photo.jpg', 'staffid' => 3, 'dateadded' => null], ['id' => 11, 'rel_id' => 1, 'rel_type' => 'lead', 'file_name' => 'plan.pdf', 'staffid' => 3, 'dateadded' => '2026-07-04 08:00:00'],
            ['id' => 12, 'rel_id' => 1, 'rel_type' => 'lead', 'file_name' => 'gone.pdf', 'staffid' => 3, 'dateadded' => null]]);

        $this->artisan('crm:complete-legacy-records', ['--uploads' => $uploads, '--dry-run' => true])->assertSuccessful();
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertSame(0, CustomField::query()->where('record_type', 'lead')->count());
        $this->artisan('crm:complete-legacy-records', ['--uploads' => "{$uploads}/nowhere"])->assertFailed();
        foreach ([1, 2] as $run) {
            $this->artisan('crm:complete-legacy-records', ['--uploads' => $uploads])->assertSuccessful();
            $lead->refresh();
            $this->assertSame(['2026-07-01 13:00:00', ['From a web form' => 'Yes']], [$lead->assigned_at->toDateTimeString(), $lead->custom_fields]);
            $this->assertSame('2026-07-02 14:00:00', $note->refresh()->contacted_at->toDateTimeString());
            $fields = CustomField::query()->where('record_type', 'lead')->orderBy('position')->get();
            $this->assertSame([['APN', 'text'], ['Work wanted', 'multiselect']], $fields->map(fn (CustomField $field): array => [$field->name, $field->type])->all());
            $this->assertSame(['Roof', 'Doors', 'Windows'], $fields[1]->options);
            $this->assertSame(['30-1234', "Roof\nDoors"], CustomFieldValue::query()->where('record_id', $lead->id)->orderBy('custom_field_id')->get()->pluck('value')->all());
            $task->refresh();
            $this->assertSame(['testing', true, $expense->id, 'Before noon'], [$task->status, $task->is_public, $task->expense_id, $task->description]);
            $this->assertSame('2026-07-03 16:00:00', $done->refresh()->completed_at->toDateTimeString());
            $this->assertSame($staff->id, $item->refresh()->assigned_to);
            $this->assertSame(['Take photos'], ChecklistTemplate::query()->pluck('body')->all());
            $this->assertSame($task->id, $file->refresh()->task_id);
            $brought = CustomerFile::query()->where('lead_id', $lead->id)->sole();
            $this->assertSame(['plan.pdf', 'plan', '2026-07-04 12:00:00'], [$brought->name, Storage::disk('local')->get($brought->storagePath()), $brought->created_at->toDateTimeString()]);
        }
    }

    public function test_expenses_and_tickets_get_their_category_reference_tax_service_and_project_once(): void
    {
        $schema = Schema::connection('legacy');
        foreach (['tblexpenses' => ['id', 'category', 'reference_no', 'paymentmode', 'tax', 'tax2'], 'tblexpenses_categories' => ['id', 'name'], 'tblpayment_modes' => ['id', 'name'], 'tbltaxes' => ['id', 'name', 'taxrate'],
            'tbltickets' => ['ticketid', 'service', 'project_id', 'cc', 'merged_ticket_id'], 'tblservices' => ['serviceid', 'name']] as $table => $columns) {
            $schema->create($table, function (Blueprint $blueprint) use ($columns): void {
                foreach ($columns as $column) {
                    $blueprint->string($column)->nullable();
                }
            });
        }
        $legacy = DB::connection('legacy');
        $legacy->table('tblexpenses_categories')->insert(['id' => 4, 'name' => 'Bank Fees']);
        $legacy->table('tblpayment_modes')->insert(['id' => 2, 'name' => 'Chase Credit Card']);
        $legacy->table('tbltaxes')->insert(['id' => 1, 'name' => 'Sales tax', 'taxrate' => '7.00']);
        $legacy->table('tblservices')->insert(['serviceid' => 6, 'name' => 'Warranty']);
        $legacy->table('tblexpenses')->insert([['id' => 1, 'category' => 4, 'reference_no' => 'TX-1', 'paymentmode' => '2', 'tax' => 1, 'tax2' => 0], ['id' => 2, 'category' => 4, 'reference_no' => null, 'paymentmode' => '', 'tax' => 0, 'tax2' => 0]]);
        $legacy->table('tbltickets')->insert([['ticketid' => 9, 'service' => 6, 'project_id' => 3, 'cc' => 'Ann@example.com, nothing', 'merged_ticket_id' => null]]);
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $project = Project::factory()->create(['customer_account_id' => $contact->customer_account_id]);
        $make = fn (string $title, ?string $notes): Expense => tap((new Expense)->forceFill(['title' => $title, 'notes' => $notes, 'amount_cents' => 10_700, 'spent_on' => '2026-07-01', 'category' => 'other', 'recorded_by' => $contact->id]))->save();
        $fee = $make('Wire', "For the deposit\nReference: TX-1\nLegacy category: Bank Fees");
        // Somebody already tidied this one up here.
        $kept = $make('Other wire', 'Fine as it is');
        $ticket = SupportTicket::create(['subject' => 'Leak', 'status' => 'closed', 'customer_account_id' => $contact->customer_account_id, 'contact_id' => $contact->id]);
        $this->remember('expenses', 1, 'expenses', $fee->id);
        $this->remember('expenses', 2, 'expenses', $kept->id);
        $this->remember('tickets', 9, 'support_tickets', $ticket->id);
        $this->remember('projects', 3, 'projects', $project->id);

        foreach ([1, 2] as $run) {
            $this->artisan('crm:complete-legacy-records')->assertSuccessful();
            $fee->refresh();
            $this->assertSame(['bank_fees', 'TX-1', 'card', 700, 10_700, 'For the deposit'], [$fee->category, $fee->reference, $fee->payment_method, $fee->tax_cents, $fee->amount_cents, $fee->notes]);
            $this->assertSame(['other', 'Fine as it is'], [$kept->refresh()->category, $kept->notes]);
            $ticket->refresh();
            $this->assertSame(['Warranty', $project->id, ['ann@example.com']], [$ticket->service->name, $ticket->project_id, $ticket->cc]);
        }
        $this->assertSame(1, ExpenseCategory::query()->where('name', 'Bank Fees')->count());
    }
}
