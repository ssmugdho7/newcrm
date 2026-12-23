<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectMilestone;
use App\Models\ProjectStatus;
use App\Models\SalesDocument;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\TimeEntry;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\Phrases;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Projects as in the legacy CRM: own statuses, counters, filters, file, bulk changes, dates, copies, money and invoicing. */
class ProjectWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $crew;

    private CustomerAccount $account;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create(['role' => UserRole::Admin]);
        $this->crew = User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]);
        $this->account = CustomerAccount::factory()->create(['name' => 'Rivera Family']);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    private function statusId(string $name): int
    {
        return ProjectStatus::query()->where('name', $name)->valueOrFail('id');
    }

    private function project(array $values = []): Project
    {
        $project = Project::factory()->for($this->account)->create(['name' => 'Kitchen', 'summary' => '', 'client_visible' => true]);
        $project->forceFill($values)->save();

        return $project;
    }

    private function task(Project $project, string $name, array $values = []): Task
    {
        $task = new Task(['name' => $name, 'status' => 'not_started', 'client_visible' => false]);
        $task->forceFill($values + ['project_id' => $project->id])->save();

        return $task;
    }

    private function worked(Task $task, int $minutes): TimeEntry
    {
        $entry = new TimeEntry;
        $entry->forceFill(['task_id' => $task->id, 'project_id' => $task->project_id, 'user_id' => $this->crew->id, 'started_at' => '2026-12-01 14:00:00', 'ended_at' => '2026-12-01 18:00:00', 'minutes' => $minutes])->save();

        return $entry;
    }

    public function test_a_project_is_saved_with_the_companys_status_dates_and_price(): void
    {
        $body = ['customer_account_id' => $this->account->id, 'name' => 'Roof', 'summary' => null, 'project_status_id' => $this->statusId('Construction Started'), 'client_visible' => true, 'starts_on' => '2026-12-01',
            'deadline_on' => '2026-11-01', 'billing_type' => 'fixed', 'cost_cents' => 4_500_000, 'estimated_hours' => 120.5, 'member_ids' => [$this->crew->id]];
        $this->as($this->admin)->postJson('/api/v1/projects', $body)->assertUnprocessable()->assertJsonValidationErrors('deadline_on');
        $id = $this->postJson('/api/v1/projects', ['deadline_on' => '2027-01-15'] + $body)->assertCreated()
            ->assertJsonPath('data.status', 'in_progress')->assertJsonPath('data.project_status.name', 'Construction Started')->assertJsonPath('data.cost_cents', 4_500_000)->assertJsonPath('data.percent', 0)->json('data.id');
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $this->crew->id, 'kind' => 'project.member', 'url' => "/admin/projects/{$id}"]);

        // The crew sees the project without what it costs.
        $this->as($this->crew)->getJson("/api/v1/projects/{$id}")->assertOk()->assertJsonPath('data.name', 'Roof')->assertJsonMissingPath('data.cost_cents')->assertJsonMissingPath('data.rate_cents');
        $this->getJson("/api/v1/projects/{$id}/overview")->assertOk()->assertJsonPath('data.money', null)->assertJsonMissingPath('data.counts.invoices');
        $this->getJson('/api/v1/projects/summary')->assertOk()->assertJsonPath('data.value_cents', null)->assertJsonPath('data.total', 1);
        $this->getJson('/api/v1/projects?sort=cost')->assertForbidden();

        // Finished work counts as done, and progress set by hand wins over the tasks.
        $project = Project::findOrFail($id);
        $this->task($project, 'Tear off', ['status' => 'completed']);
        $this->task($project, 'Shingles');
        $this->as($this->admin)->getJson("/api/v1/projects/{$id}")->assertJsonPath('data.percent', 50);
        $this->putJson("/api/v1/projects/{$id}", ['name' => 'Roof', 'summary' => '', 'project_status_id' => $this->statusId('On Hold'), 'client_visible' => true, 'progress' => 80, 'member_ids' => [$this->crew->id]])
            ->assertOk()->assertJsonPath('data.percent', 80)->assertJsonPath('data.deadline_on', '2027-01-15');
        $this->assertDatabaseHas('project_activities', ['project_id' => $id, 'summary' => 'moved the project from Construction Started to On Hold']);
        $this->assertSame(1, CrmNotification::query()->where('kind', 'project.member')->count());
    }

    public function test_the_list_is_counted_filtered_sorted_and_exported(): void
    {
        $late = $this->project(['name' => 'Late roof', 'status' => 'in_progress', 'project_status_id' => $this->statusId('Construction Started'), 'deadline_on' => '2026-01-10', 'cost_cents' => 1_000_000]);
        $soon = $this->project(['name' => 'Bath', 'status' => 'planning', 'project_status_id' => $this->statusId('Permits Pending'), 'deadline_on' => BusinessDay::today()->addDays(9)->toDateString(), 'cost_cents' => 500_000]);
        $old = $this->project(['name' => 'Porch', 'status' => 'planning']);
        $gone = $this->project(['name' => 'Pool', 'status' => 'cancelled', 'project_status_id' => $this->statusId('Cancelled'), 'cost_cents' => 9_000_000, 'deadline_on' => '2026-01-01']);
        $late->members()->attach($this->crew);

        $summary = $this->as($this->admin)->getJson('/api/v1/projects/summary')->assertOk()->assertJsonPath('data.states.active', 3)->assertJsonPath('data.states.overdue', 1)
            ->assertJsonPath('data.value_cents', 1_500_000)->assertJsonPath('data.billed_cents', 0)->assertJsonPath('data.unset.planning', 1)->json('data.statuses');
        $this->assertSame(1, collect($summary)->firstWhere('name', 'Cancelled')['count']);
        $names = fn (string $query): array => array_column($this->getJson("/api/v1/projects?{$query}")->assertOk()->json('data'), 'name');
        // The nearest deadline first, projects without one last.
        $this->assertSame(['Pool', 'Late roof', 'Bath', 'Porch'], $names('sort=deadline_on'));
        $this->assertSame(['Late roof'], $names('state=overdue'));
        $this->assertSame(['Porch'], $names('status=planning'));
        $this->assertSame(['Bath'], $names('status='.$this->statusId('Permits Pending')));
        $this->assertSame(['Late roof'], $names("member={$this->crew->id}"));
        $this->assertCount(4, $names('q=rivera'));
        $this->assertSame(['Late roof'], $names('deadline_from=2026-01-05&deadline_to=2026-02-01'));

        $this->putJson("/api/v1/projects/{$old->id}/pin", ['pinned' => true])->assertOk();
        $this->assertSame(['Porch'], $names('state=pinned'));
        $this->as($this->crew)->getJson('/api/v1/projects?state=pinned')->assertOk()->assertJsonPath('total', 0);
        $this->putJson("/api/v1/projects/{$soon->id}/pin", ['pinned' => true])->assertNotFound();
        $csv = $this->getJson('/api/v1/projects/export')->assertOk()->getContent();
        $this->assertStringContainsString('Late roof', $csv);
        $this->assertStringNotContainsString('Bath', $csv);
        $this->assertStringNotContainsString('Total cost', $csv);
        $this->assertStringContainsString('10000.00', $this->as($this->admin)->getJson("/api/v1/projects/export?ids[]={$late->id}")->assertOk()->getContent());
        $this->assertSame(3, $this->getJson('/api/v1/projects/timelines')->assertOk()->json('meta.total'));
        $this->assertSame('cancelled', $gone->status);
    }

    public function test_projects_move_together_but_a_permit_still_holds_one_back(): void
    {
        [$free, $held] = [$this->project(['name' => 'Free']), $this->project(['name' => 'Held', 'permit_required' => true])];
        $done = $this->statusId('Completed');
        $this->as($this->crew)->postJson('/api/v1/projects/bulk', ['ids' => [$free->id], 'action' => 'status', 'project_status_id' => $done])->assertForbidden();
        $this->as($this->admin)->postJson('/api/v1/projects/bulk', ['ids' => [$free->id, $held->id], 'action' => 'status', 'project_status_id' => $done])->assertOk()->assertJsonPath('data.changed', 1)->assertJsonPath('data.kept', 1);
        $this->assertSame(['completed', BusinessDay::date()], [$free->refresh()->status, $free->finished_on->toDateString()]);
        $this->assertSame('planning', $held->refresh()->status);
        $this->patchJson("/api/v1/projects/{$held->id}/status", ['project_status_id' => $done])->assertUnprocessable()->assertJsonValidationErrors('status');
        // Cancelling isn't finishing.
        $this->patchJson("/api/v1/projects/{$held->id}/status", ['project_status_id' => $this->statusId('Cancelled')])->assertOk()->assertJsonPath('data.status', 'cancelled');

        $open = $this->project();
        $task = $this->task($open, 'Paint');
        $this->patchJson("/api/v1/projects/{$open->id}/status", ['project_status_id' => $done, 'finish_tasks' => true])->assertOk()->assertJsonPath('data.percent', 100);
        $this->assertSame('completed', $task->refresh()->status);
        $this->patchJson("/api/v1/projects/{$open->id}/status", ['project_status_id' => $this->statusId('In legal')])->assertOk()->assertJsonPath('data.finished_on', null);

        $this->postJson('/api/v1/projects/bulk', ['ids' => [$free->id], 'action' => 'delete'])->assertUnprocessable();
        $this->postJson('/api/v1/projects/bulk', ['ids' => [$free->id], 'action' => 'delete', 'confirmation' => 'DELETE'])->assertOk();
        $this->assertSoftDeleted($free);
    }

    public function test_new_dates_and_delay_notes_stay_in_the_activity(): void
    {
        $project = $this->project(['starts_on' => '2026-12-01', 'deadline_on' => '2026-12-20']);
        $url = "/api/v1/projects/{$project->id}/timeline";
        $this->as($this->crew)->patchJson($url, ['reason' => 'Rain'])->assertForbidden();
        $same = ['starts_on' => '2026-12-01', 'deadline_on' => '2026-12-20'];
        $this->as($this->admin)->patchJson($url, $same)->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->patchJson($url, $same + ['reason' => 'Waiting for windows'])->assertOk();
        $this->patchJson($url, ['starts_on' => '2026-12-01', 'deadline_on' => '2027-01-08', 'reason' => 'Rain'])->assertOk()->assertJsonPath('data.deadline_on', '2027-01-08');
        app()->setLocale('en');
        $this->assertSame('movió la fecha límite del 20 dic 2026 al 8 ene 2027', Phrases::history('moved the deadline from Dec 20, 2026 to Jan 8, 2027', 'es'));
        $this->assertSame(['noted a delay: Waiting for windows', 'moved the deadline from Dec 20, 2026 to Jan 8, 2027', 'noted a delay: Rain'], ProjectActivity::query()->where('project_id', $project->id)->orderBy('id')->pluck('summary')->all());
    }

    public function test_a_copy_takes_what_was_chosen_and_moves_the_dates(): void
    {
        $from = $this->project(['starts_on' => '2026-06-01', 'cost_cents' => 700_000, 'status' => 'completed']);
        $former = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [], 'disabled_at' => now()]);
        $from->members()->attach([$this->crew->id, $former->id]);
        $step = new ProjectMilestone(['name' => 'Demo', 'due_on' => '2026-06-10', 'status' => 'completed', 'client_visible' => true]);
        $step->project_id = $from->id;
        $step->save();
        $task = $this->task($from, 'Remove cabinets', ['status' => 'completed', 'due_on' => '2026-06-08', 'project_milestone_id' => $step->id, 'priority' => 'high']);
        $task->assignees()->attach([$this->crew->id, $former->id]);
        (new TaskChecklistItem)->forceFill(['task_id' => $task->id, 'body' => 'Turn off water', 'position' => 1, 'created_by' => $this->admin->id, 'done_at' => now()])->save();
        $body = ['name' => 'Kitchen two', 'customer_account_id' => $this->account->id, 'starts_on' => '2026-07-01'];
        $id = $this->as($this->admin)->postJson("/api/v1/projects/{$from->id}/copy", $body + array_fill_keys(['members', 'milestones', 'tasks', 'checklists', 'assignees', 'followers'], true))->assertCreated()
            ->assertJsonPath('data.status', 'planning')->assertJsonPath('data.cost_cents', 700_000)->assertJsonPath('data.members.0.id', $this->crew->id)->assertJsonCount(1, 'data.members')->json('data.id');
        $copy = Task::query()->where('project_id', $id)->with(['assignees', 'checklistItems', 'milestone'])->sole();
        $this->assertSame(['not_started', '2026-07-08', 'high', 'Demo'], [$copy->status, $copy->due_on->toDateString(), $copy->priority, $copy->milestone->name]);
        $this->assertSame('2026-07-10', $copy->milestone->due_on->toDateString());
        $this->assertSame([$this->crew->id], $copy->assignees->pluck('id')->all());
        $this->assertNull($copy->checklistItems->sole()->done_at);
        $bare = $this->postJson("/api/v1/projects/{$from->id}/copy", $body)->assertCreated()->json('data.id');
        $this->assertSame(0, Task::query()->where('project_id', $bare)->count());
    }

    public function test_the_overview_adds_up_and_hours_become_an_invoice_once(): void
    {
        $project = $this->project(['billing_type' => 'task_hours', 'rate_cents' => 5000, 'cost_cents' => 1_000_000, 'starts_on' => '2026-01-01', 'deadline_on' => '2026-01-31', 'status' => 'in_progress']);
        $tile = $this->task($project, 'Tile', ['billable' => true, 'hourly_rate_cents' => 8000]);
        $paint = $this->task($project, 'Paint', ['billable' => true]);
        $this->worked($tile, 90);
        $this->worked($tile, 30);
        $this->worked($paint, 60);
        $this->worked($this->task($project, 'Clean'), 45);
        foreach ([['Lumber', 12_000, true], ['Gas', 3_000, false]] as [$title, $cents, $billable]) {
            (new Expense)->forceFill(['title' => $title, 'category' => 'materials', 'amount_cents' => $cents, 'spent_on' => '2026-01-05', 'billable' => $billable, 'project_id' => $project->id, 'recorded_by' => $this->admin->id])->save();
        }
        $this->as($this->admin)->getJson("/api/v1/projects/{$project->id}/overview")->assertOk()
            ->assertJsonPath('data.minutes', ['logged' => 225, 'billable' => 180, 'billed' => 0, 'unbilled' => 180])
            ->assertJsonPath('data.money.margin_cents', 985_000)->assertJsonPath('data.money.expenses.unbilled_cents', 12_000)
            ->assertJsonPath('data.days.late', true)->assertJsonPath('data.days.total', 30)->assertJsonPath('data.counts.tasks', 3);

        $seller = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE, Permissions::SALES_VIEW]]);
        $this->as($seller)->getJson("/api/v1/projects/{$project->id}/billables")->assertForbidden();
        $open = $this->as($this->admin)->getJson("/api/v1/projects/{$project->id}/billables")->assertOk()->assertJsonCount(2, 'data.tasks')->assertJsonCount(1, 'data.expenses')->json('data');
        $body = ['task_ids' => array_column($open['tasks'], 'id'), 'expense_ids' => array_column($open['expenses'], 'id')];
        $this->postJson("/api/v1/projects/{$project->id}/invoice", ['lines' => 'none'])->assertUnprocessable();
        $id = $this->postJson("/api/v1/projects/{$project->id}/invoice", $body + ['lines' => 'tasks'])->assertCreated()->json('data.id');
        $invoice = SalesDocument::findOrFail($id);
        // Two hours at the task's $80, one at the project's $50, and the lumber.
        $this->assertSame([33_000, 'draft', $project->id], [$invoice->total_cents, $invoice->status, $invoice->project_id]);
        $this->assertSame(['Tile', 'Paint', 'Lumber'], array_column($invoice->items, 'description'));
        $this->getJson("/api/v1/projects/{$project->id}/billables")->assertJsonCount(0, 'data.tasks')->assertJsonCount(0, 'data.expenses')->assertJsonPath('data.left_cents', 967_000);
        // The hours come back when the invoice is thrown away.
        $invoice->moveToTrash($this->admin);
        $this->getJson("/api/v1/projects/{$project->id}/billables")->assertJsonCount(2, 'data.tasks');
        $single = $this->postJson("/api/v1/projects/{$project->id}/invoice", ['lines' => 'single', 'task_ids' => $body['task_ids']])->assertCreated()->json('data.id');
        $this->assertSame([[2, 8000], [1, 5000]], array_map(fn (array $item): array => [$item['quantity'], $item['unit_cents']], SalesDocument::findOrFail($single)->items));
        $this->postJson("/api/v1/projects/{$project->id}/invoice", ['lines' => 'amount', 'amount_cents' => 250_000])->assertCreated();
    }

    public function test_only_administrators_change_the_statuses(): void
    {
        $body = ['name' => 'Punch list', 'phase' => 'in_progress', 'color' => '#123456'];
        $this->as($this->crew)->getJson('/api/v1/project-statuses')->assertOk()->assertJsonCount(23, 'data')->assertJsonPath('data.0.name', 'Not Started Yet');
        $this->postJson('/api/v1/project-statuses', $body)->assertForbidden();
        $id = $this->as($this->admin)->postJson('/api/v1/project-statuses', $body)->assertCreated()->json('data.id');
        $this->postJson('/api/v1/project-statuses', $body)->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->patchJson("/api/v1/project-statuses/{$id}", ['phase' => 'completed'])->assertOk();
        $this->project(['project_status_id' => $id]);
        $this->patchJson("/api/v1/project-statuses/{$id}", ['phase' => 'planning'])->assertConflict();
        $this->patchJson("/api/v1/project-statuses/{$id}", ['name' => 'Punch out'])->assertOk()->assertJsonPath('data.name', 'Punch out');
        $this->deleteJson("/api/v1/project-statuses/{$id}")->assertConflict();
        $this->putJson('/api/v1/project-statuses/order', ['ids' => [$id, $this->statusId('Completed')]])->assertOk();
        $this->assertSame(1, ProjectStatus::findOrFail($id)->position);
        $this->deleteJson('/api/v1/project-statuses/'.$this->statusId('In legal'))->assertNoContent();
    }

    public function test_a_task_keeps_its_start_priority_and_milestone(): void
    {
        [$project, $other] = [$this->project(), $this->project()];
        $step = new ProjectMilestone(['name' => 'Rough-in', 'status' => 'planned', 'client_visible' => true]);
        $step->project_id = $project->id;
        $step->save();
        $body = ['name' => 'Wire', 'description' => null, 'status' => 'not_started', 'priority' => 'urgent', 'starts_on' => '2026-12-05', 'due_on' => '2026-12-09', 'client_visible' => false, 'billable' => true, 'hourly_rate_cents' => 9000, 'project_milestone_id' => $step->id];
        $this->as($this->admin)->postJson('/api/v1/tasks', ['project_id' => $other->id] + $body)->assertUnprocessable()->assertJsonValidationErrors('project_milestone_id');
        $this->postJson('/api/v1/tasks', ['project_id' => $project->id, 'due_on' => '2026-12-01'] + $body)->assertUnprocessable()->assertJsonValidationErrors('due_on');
        $id = $this->postJson('/api/v1/tasks', ['project_id' => $project->id] + $body)->assertCreated()->assertJsonPath('data.priority', 'urgent')->assertJsonPath('data.milestone.name', 'Rough-in')->json('data.id');
        $this->getJson("/api/v1/projects/{$project->id}/gantt")->assertOk()->assertJsonPath('data.tasks.0.starts_on', '2026-12-05')->assertJsonPath('data.tasks.0.milestone_id', $step->id)->assertJsonCount(1, 'data.milestones');
        $project->members()->attach($this->crew);
        $this->as($this->crew)->getJson("/api/v1/tasks/{$id}")->assertOk()->assertJsonMissingPath('data.hourly_rate_cents');
        $this->getJson("/api/v1/projects/{$other->id}/gantt")->assertNotFound();
    }

    public function test_a_projects_expenses_appointments_and_timesheets_are_its_own(): void
    {
        [$project, $other] = [$this->project(), $this->project()];
        $task = $this->task($project, 'Demo');
        (new TimeEntry)->forceFill(['task_id' => $task->id, 'project_id' => $project->id, 'user_id' => $this->crew->id, 'started_at' => '2026-12-01 14:00:00', 'ended_at' => '2026-12-01 15:00:00', 'minutes' => 60, 'note' => 'Demo'])->save();
        foreach ([$project, $other] as $job) {
            (new Expense)->forceFill(['title' => "For {$job->id}", 'category' => 'materials', 'amount_cents' => 500, 'spent_on' => '2026-12-01', 'project_id' => $job->id, 'recorded_by' => $this->admin->id])->save();
            (new Appointment)->forceFill(['title' => "At {$job->id}", 'status' => 'scheduled', 'starts_at' => '2026-12-02 14:00:00', 'ends_at' => '2026-12-02 15:00:00', 'project_id' => $job->id, 'customer_account_id' => $job->customer_account_id, 'created_by' => $this->admin->id])->save();
        }
        $this->as($this->admin)->getJson("/api/v1/expenses?project={$project->id}")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', "For {$project->id}")->assertJsonPath('meta.total_cents', 500);
        $this->getJson("/api/v1/appointments?project={$project->id}")->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', "At {$project->id}");
        $this->getJson('/api/v1/appointments')->assertUnprocessable();
        $this->getJson("/api/v1/projects/{$project->id}/time")->assertOk()->assertJsonCount(1, 'data.entries')->assertJsonPath('data.entries.0.user', $this->crew->name)->assertJsonPath('data.entries.0.note', 'Demo');
        $this->as($this->crew)->getJson("/api/v1/projects/{$other->id}/time")->assertNotFound();
    }
}
