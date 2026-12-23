<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\Expense;
use App\Models\Project;
use App\Models\RecordTag;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\TimeEntry;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Tasks as in the legacy CRM: counters, filters, file, bulk changes, copies, files, public ones, saved checklist items and the overview. */
class TaskWorkspaceTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $crew;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create(['role' => UserRole::Admin, 'name' => 'Ana Admin']);
        $this->crew = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [], 'name' => 'Cruz Crew']);
        $this->project = Project::factory()->for(CustomerAccount::factory()->create(['name' => 'Rivera Family']))->create(['name' => 'Kitchen', 'summary' => '', 'client_visible' => true]);
        $this->project->members()->attach($this->crew);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    private function task(string $name, array $values = [], ?User $on = null): Task
    {
        $task = (new Task)->forceFill($values + ['name' => $name, 'status' => 'not_started', 'client_visible' => false, 'project_id' => $this->project->id]);
        $task->save();
        $task->assignees()->attach($on === null ? [] : [$on->id]);

        return $task;
    }

    /** @return list<string> */
    private function names(User $user, string $query): array
    {
        return $this->as($user)->getJson("/api/v1/tasks?{$query}")->assertOk()->collect('data')->pluck('name')->all();
    }

    public function test_the_counters_filters_and_file_follow_what_each_person_sees(): void
    {
        $today = BusinessDay::today();
        $this->task('Tile', ['status' => 'in_progress', 'priority' => 'urgent', 'starts_on' => $today->subDay()->toDateString(), 'due_on' => $today->addDay()->toDateString(), 'billable' => true], $this->crew);
        $this->task('Paint', ['due_on' => $today->subDays(2)->toDateString()]);
        $this->task('Permit', ['status' => 'testing', 'starts_on' => $today->addDays(4)->toDateString()]);
        $this->task('Demo', ['status' => 'completed'], $this->crew);
        $this->task('Boss only', ['project_id' => null, 'created_by' => $this->admin->id, 'priority' => 'low']);
        $this->task('For everyone', ['project_id' => null, 'created_by' => $this->admin->id, 'is_public' => true, 'repeat_every' => 1, 'repeat_unit' => 'week']);

        $summary = $this->as($this->crew)->getJson('/api/v1/tasks/summary')->assertOk()->assertJsonPath('data.total', 5)->json('data');
        $this->assertSame(['key' => 'in_progress', 'count' => 1, 'mine' => 1], collect($summary['statuses'])->firstWhere('key', 'in_progress'));
        $this->assertSame(['open' => 4, 'mine' => 2, 'following' => 0, 'unassigned' => 3, 'today' => 1, 'overdue' => 1, 'week' => 1, 'upcoming' => 1, 'recurring' => 1, 'billable' => 1, 'billed' => 0], $summary['states']);
        $this->as($this->admin)->getJson('/api/v1/tasks/summary')->assertJsonPath('data.total', 6);

        $this->assertSame(['For everyone', 'Permit', 'Paint', 'Tile'], $this->names($this->crew, 'state=open'));
        $this->assertSame(['Permit'], $this->names($this->crew, 'status=testing'));
        $this->assertSame(['Tile', 'Demo'], $this->names($this->crew, "member={$this->crew->id}&sort=priority&direction=desc"));
        $this->assertSame(['Boss only'], $this->names($this->admin, 'priority=low'));
        $this->assertSame(['For everyone'], $this->names($this->crew, 'standalone=1'));
        $this->assertSame(['Paint', 'Tile'], array_slice($this->names($this->crew, 'sort=due_on&direction=asc'), 0, 2));
        $this->assertSame(['Tile'], $this->names($this->crew, 'due_from='.$today->toDateString()));
        $this->as($this->crew)->getJson('/api/v1/tasks?state=today')->assertJsonPath('data.0.can_edit', false)->assertJsonPath('data.0.can_move', true)->assertJsonPath('data.0.about', ['kind' => 'project', 'id' => $this->project->id, 'name' => 'Kitchen']);

        $file = $this->as($this->crew)->get('/api/v1/tasks/export')->assertOk()->getContent();
        $this->assertStringContainsString('For everyone', $file);
        $this->assertStringNotContainsString('Boss only', $file);
    }

    public function test_many_tasks_change_at_once_within_each_persons_rights(): void
    {
        $mine = $this->task('Tile', [], $this->crew);
        $other = $this->task('Paint', ['starts_on' => '2026-12-20']);
        $ids = [$mine->id, $other->id];
        $step = $this->project->milestones()->create(['name' => 'Rough', 'status' => 'planned', 'client_visible' => false]);

        $this->as($this->crew)->postJson('/api/v1/tasks/bulk', ['ids' => $ids])->assertJsonValidationErrors('ids');
        $this->as($this->crew)->postJson('/api/v1/tasks/bulk', ['ids' => $ids, 'status' => 'completed'])->assertOk()->assertJsonPath('data', ['changed' => 1, 'kept' => 1]);
        $this->assertNotNull($mine->refresh()->completed_at);
        $this->as($this->crew)->postJson('/api/v1/tasks/bulk', ['ids' => $ids, 'priority' => 'high'])->assertJsonPath('data.changed', 0);

        $this->as($this->admin)->postJson('/api/v1/tasks/bulk', ['ids' => $ids, 'status' => 'in_progress', 'priority' => 'high', 'billable' => true, 'project_milestone_id' => $step->id, 'tags' => ['Roof'], 'assignee_ids' => [$this->crew->id]])
            ->assertJsonPath('data', ['changed' => 2, 'kept' => 0]);
        $this->assertSame(['in_progress', 'high', true, $step->id, null], [$mine->refresh()->status, $mine->priority, $mine->billable, $mine->project_milestone_id, $mine->completed_at]);
        $this->assertSame(['Roof'], RecordTag::of('task', $other->id));
        $this->assertSame([$this->crew->id], $other->assignees()->pluck('users.id')->all());
        $this->assertSame(1, CrmNotification::query()->where('user_id', $this->crew->id)->where('kind', 'task.assigned')->count());

        // Not on the project's team, a due date before the start, and a milestone of another project.
        $this->as($this->admin)->postJson('/api/v1/tasks/bulk', ['ids' => $ids, 'assignee_ids' => [$this->admin->id]])->assertJsonPath('data.changed', 0);
        $this->as($this->admin)->postJson('/api/v1/tasks/bulk', ['ids' => $ids, 'due_on' => '2026-12-01'])->assertJsonPath('data', ['changed' => 1, 'kept' => 1]);
        $loose = $this->task('Loose', ['project_id' => null, 'created_by' => $this->crew->id]);
        $this->as($this->admin)->postJson('/api/v1/tasks/bulk', ['ids' => [$loose->id], 'project_milestone_id' => $step->id])->assertJsonPath('data.kept', 1);

        $this->as($this->crew)->postJson('/api/v1/tasks/bulk', ['ids' => [...$ids, $loose->id], 'delete' => true, 'confirmation' => 'DELETE'])->assertJsonPath('data', ['changed' => 1, 'kept' => 2]);
        $this->assertSoftDeleted($loose);
    }

    public function test_a_task_is_copied_with_what_was_asked_for(): void
    {
        $task = $this->task('Tile', ['status' => 'completed', 'priority' => 'high', 'description' => 'Porcelain'], $this->crew);
        (new TaskChecklistItem)->forceFill(['task_id' => $task->id, 'body' => 'Grout', 'position' => 1, 'done_at' => now(), 'created_by' => $this->admin->id])->save();
        RecordTag::replace('task', $task->id, ['Bath']);
        $body = ['name' => 'Tile, second bath', 'status' => 'not_started', 'due_on' => '2027-01-10', 'assignees' => true, 'checklist' => true, 'tags' => true];
        $this->as($this->crew)->postJson("/api/v1/tasks/{$task->id}/copy", $body)->assertForbidden();
        $id = $this->as($this->admin)->postJson("/api/v1/tasks/{$task->id}/copy", $body)->assertCreated()->assertJsonPath('data.priority', 'high')->json('data.id');
        $copy = Task::query()->findOrFail($id);
        $this->assertSame(['Porcelain', '2027-01-10', null, ['Bath'], [$this->crew->id]], [$copy->description, $copy->due_on->toDateString(), $copy->completed_at, RecordTag::of('task', $id), $copy->assignees()->pluck('users.id')->all()]);
        $this->assertSame(['Grout', null], [$copy->checklistItems()->sole()->body, $copy->checklistItems()->sole()->done_at]);
    }

    public function test_a_public_task_is_for_the_whole_team_and_what_it_is_about_only_for_who_may_open_it(): void
    {
        $expense = new Expense;
        $expense->forceFill(['title' => 'Crane rental', 'amount_cents' => 90000, 'spent_on' => '2026-12-01', 'category' => 'equipment', 'recorded_by' => $this->admin->id])->save();
        $body = ['name' => 'Check the receipt', 'status' => 'not_started', 'client_visible' => false, 'expense_id' => $expense->id, 'checklist' => ['Find it', 'Scan it']];
        $this->as($this->crew)->postJson('/api/v1/tasks', $body)->assertNotFound();
        $task = $this->as($this->admin)->postJson('/api/v1/tasks', $body)->assertCreated()->assertJsonPath('data.about', ['kind' => 'expense', 'id' => $expense->id, 'name' => 'Crane rental'])->json('data.id');
        $this->as($this->crew)->getJson("/api/v1/tasks/{$task}")->assertNotFound();
        $this->as($this->admin)->putJson("/api/v1/tasks/{$task}", ['name' => 'Check the receipt', 'status' => 'review', 'client_visible' => false, 'is_public' => true])->assertOk();
        $seen = $this->as($this->crew)->getJson("/api/v1/tasks/{$task}")->assertOk()->assertJsonPath('data.about', null)->assertJsonPath('data.can_edit', false)->assertJsonCount(2, 'data.checklist');
        $this->assertStringNotContainsString('Crane rental', $seen->getContent());
        $this->as($this->crew)->patchJson("/api/v1/tasks/{$task}/status", ['status' => 'completed'])->assertForbidden();
    }

    public function test_files_on_a_task_are_for_the_people_who_see_it(): void
    {
        Storage::fake('local');
        $task = $this->task('Tile', [], $this->crew);
        $private = $this->task('Boss only', ['project_id' => null, 'created_by' => $this->admin->id, 'customer_account_id' => $this->project->customer_account_id]);
        $upload = fn (): array => ['file' => UploadedFile::fake()->createWithContent('tile.txt', 'photo')];
        $url = "/api/v1/records/task/{$task->id}/files";
        $this->as($this->crew)->postJson($url, $upload() + ['customer_visible' => '1'])->assertJsonValidationErrors('customer_visible');
        $own = $this->as($this->crew)->postJson($url, $upload())->assertCreated()->json('data.id');
        $this->assertSame([$this->project->id, $this->project->customer_account_id], [CustomerFile::query()->find($own)->project_id, CustomerFile::query()->find($own)->customer_account_id]);
        $shared = $this->as($this->admin)->postJson($url, $upload() + ['customer_visible' => '1'])->assertCreated()->json('data.id');
        $this->as($this->crew)->deleteJson("{$url}/{$shared}", ['confirmation' => 'DELETE'])->assertForbidden();
        $this->as($this->crew)->deleteJson("{$url}/{$own}", ['confirmation' => 'DELETE'])->assertNoContent();

        $secret = $this->as($this->admin)->postJson("/api/v1/records/task/{$private->id}/files", $upload())->assertCreated()->json('data.id');
        $this->as($this->crew)->getJson("/api/v1/records/task/{$private->id}/files")->assertNotFound();
        // Nor does the customer's list of files show it to somebody who isn't on the to-do.
        $clerk = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::FILES_MANAGE]]);
        $this->assertSame([$shared], $this->as($clerk)->getJson('/api/v1/files')->assertOk()->collect('data')->pluck('id')->all());
        $this->as($clerk)->get("/api/v1/files/{$secret}/download")->assertNotFound();
    }

    public function test_checklist_items_can_be_one_persons_and_saved_for_other_tasks(): void
    {
        $task = $this->task('Tile', [], $this->crew);
        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->project->customer_account_id]);
        $this->as($this->admin)->postJson("/api/v1/tasks/{$task->id}/checklist", ['body' => 'Grout', 'assigned_to' => $contact->id])->assertJsonValidationErrors('assigned_to');
        $item = $this->as($this->admin)->postJson("/api/v1/tasks/{$task->id}/checklist", ['body' => 'Grout', 'assigned_to' => $this->crew->id])->assertCreated()->assertJsonPath('data.assigned_to.name', 'Cruz Crew')->json('data.id');
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $this->crew->id, 'title' => 'Ana Admin assigned you a checklist item on Tile']);
        $this->as($this->crew)->patchJson("/api/v1/task-checklist/{$item}", ['assigned_to' => null])->assertOk()->assertJsonPath('data.assigned_to', null);

        $saved = $this->as($this->crew)->postJson('/api/v1/checklist-templates', ['body' => 'Take photos'])->assertCreated()->json('data.id');
        $this->as($this->crew)->postJson('/api/v1/checklist-templates', ['body' => 'Take photos'])->assertCreated()->assertJsonPath('data.id', $saved);
        $other = User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]);
        $this->as($other)->getJson('/api/v1/checklist-templates')->assertJsonPath('data.0', ['id' => $saved, 'body' => 'Take photos', 'can_delete' => false]);
        $this->as($other)->deleteJson("/api/v1/checklist-templates/{$saved}")->assertForbidden();
        $this->as($this->crew)->deleteJson("/api/v1/checklist-templates/{$saved}")->assertNoContent();
    }

    public function test_the_overview_lists_a_months_work_per_person(): void
    {
        $late = $this->task('Late', ['due_on' => '2026-11-10', 'status' => 'completed', 'completed_at' => '2026-11-12 15:00:00'], $this->crew);
        $this->task('In time', ['due_on' => '2026-11-20', 'status' => 'completed', 'completed_at' => '2026-11-19 15:00:00'], $this->crew);
        $this->task('Unknown', ['starts_on' => '2026-11-02'], $this->admin);
        $this->task('December', ['due_on' => '2026-12-10'], $this->crew);
        (new TimeEntry)->forceFill(['task_id' => $late->id, 'project_id' => $this->project->id, 'user_id' => $this->crew->id, 'started_at' => '2026-11-03 14:00:00', 'ended_at' => '2026-11-03 15:30:00', 'minutes' => 90])->save();

        $rows = $this->as($this->admin)->getJson('/api/v1/tasks/overview?month=2026-11')->assertOk()->assertJsonPath('meta.total', 3)->collect('data')->keyBy('name');
        $this->assertSame([false, true, null, 90], [$rows['Late']['on_time'], $rows['In time']['on_time'], $rows['Unknown']['on_time'], $rows['Late']['minutes']]);
        $this->as($this->admin)->getJson("/api/v1/tasks/overview?month=2026-11&member={$this->crew->id}")->assertJsonPath('meta.total', 2);
        // Without the projects grant people see their own month, whoever they ask for.
        $this->as($this->crew)->getJson("/api/v1/tasks/overview?month=2026-11&member={$this->admin->id}")->assertJsonPath('meta', ['total' => 2, 'member' => $this->crew->id]);
    }
}
