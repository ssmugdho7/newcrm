<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Project;
use App\Models\Task;
use App\Models\TimeEntry;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TaskWorkTest extends TestCase
{
    use RefreshDatabase;

    private User $member;

    private User $outsider;

    private User $manager;

    private Task $task;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-04 10:00:00');
        $this->member = User::factory()->create(['role' => UserRole::Staff]);
        $this->outsider = User::factory()->create(['role' => UserRole::Staff]);
        $this->manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['projects.manage']]);
        $project = Project::factory()->create();
        $project->members()->attach($this->member);
        $this->task = $project->tasks()->create(['name' => 'Frame the deck']);
    }

    public function test_team_members_use_checklists_and_outsiders_cannot(): void
    {
        $this->authenticate($this->outsider);
        $this->postJson("/api/v1/tasks/{$this->task->id}/checklist", ['body' => 'Order joists'])->assertNotFound();

        $this->authenticate($this->member);
        $item = $this->postJson("/api/v1/tasks/{$this->task->id}/checklist", ['body' => ' Order joists '])->assertCreated()->assertJsonPath('data.body', 'Order joists')->json('data.id');
        $this->patchJson("/api/v1/task-checklist/{$item}", ['done' => true])->assertOk()->assertJsonPath('data.done', true)->assertJsonPath('data.done_by', $this->member->name);
        $this->getJson("/api/v1/tasks/{$this->task->id}")->assertJsonPath('data.checklist.0.done', true);

        $this->authenticate($this->outsider);
        $this->patchJson("/api/v1/task-checklist/{$item}", ['done' => false])->assertNotFound();
        $this->deleteJson("/api/v1/task-checklist/{$item}")->assertNotFound();

        $this->authenticate($this->manager);
        $this->deleteJson("/api/v1/task-checklist/{$item}")->assertNoContent();
        $this->getJson("/api/v1/projects/{$this->task->project_id}/activity")->assertOk()->assertJsonPath('data.0.action', 'checklist.done');
    }

    public function test_comments_can_be_removed_by_their_author_or_a_manager(): void
    {
        $other = User::factory()->create(['role' => UserRole::Staff]);
        $this->task->project->members()->attach($other);
        $this->authenticate($this->member);
        $comment = $this->postJson("/api/v1/tasks/{$this->task->id}/comments", ['body' => 'Joists arrive Friday'])->assertCreated()->assertJsonPath('data.can_delete', true)->json('data.id');

        $this->authenticate($other);
        $this->getJson("/api/v1/tasks/{$this->task->id}")->assertJsonPath('data.comments.0.can_delete', false);
        $this->deleteJson("/api/v1/task-comments/{$comment}")->assertForbidden();

        $this->authenticate($this->member);
        $this->deleteJson("/api/v1/task-comments/{$comment}")->assertNoContent();
        $this->getJson("/api/v1/tasks/{$this->task->id}")->assertJsonCount(0, 'data.comments');
    }

    public function test_one_running_timer_per_person_and_manual_time(): void
    {
        $second = $this->task->project->tasks()->create(['name' => 'Install railing']);
        $this->authenticate($this->member);
        $this->postJson("/api/v1/tasks/{$this->task->id}/timer")->assertCreated()->assertJsonPath('data.running', true);
        $this->postJson("/api/v1/tasks/{$this->task->id}/timer")->assertCreated();
        $this->assertSame(1, TimeEntry::whereNull('ended_at')->count());

        $this->travel(25)->minutes();
        $this->postJson("/api/v1/tasks/{$second->id}/timer")->assertCreated()->assertJsonPath('data.task.id', $second->id);
        $this->assertSame(25, TimeEntry::where('task_id', $this->task->id)->value('minutes'));
        $this->getJson('/api/v1/timer')->assertJsonPath('data.task.id', $second->id);

        $this->travel(90)->seconds();
        $this->postJson('/api/v1/timer/stop', ['note' => 'Posts set'])->assertOk()->assertJsonPath('data.minutes', 2)->assertJsonPath('data.note', 'Posts set');
        $this->postJson('/api/v1/timer/stop')->assertConflict();
        $this->getJson('/api/v1/timer')->assertJsonPath('data', null);

        $this->postJson("/api/v1/tasks/{$this->task->id}/time", ['minutes' => 2000, 'worked_on' => '2026-12-03'])->assertUnprocessable();
        $this->postJson("/api/v1/tasks/{$this->task->id}/time", ['minutes' => 60, 'worked_on' => '2026-12-05'])->assertUnprocessable();
        $entry = $this->postJson("/api/v1/tasks/{$this->task->id}/time", ['minutes' => 90, 'worked_on' => '2026-12-03', 'note' => 'Layout'])->assertCreated()->json('data.id');

        $this->getJson("/api/v1/tasks/{$this->task->id}")->assertJsonPath('data.time.total_minutes', 115);
        $this->getJson('/api/v1/time-entries?from=2026-12-01&to=2026-12-07')->assertJsonPath('meta.total_minutes', 117)->assertJsonCount(3, 'data');
        $this->getJson("/api/v1/time-entries?from=2026-12-01&to=2026-12-07&user={$this->manager->id}")->assertForbidden();
        $this->getJson("/api/v1/projects/{$this->task->project_id}/time")->assertJsonPath('data.total_minutes', 117)->assertJsonPath('data.people.0.minutes', 117);

        $this->authenticate($this->outsider);
        $this->postJson("/api/v1/tasks/{$this->task->id}/timer")->assertNotFound();
        $this->deleteJson("/api/v1/time-entries/{$entry}")->assertForbidden();
        $this->getJson("/api/v1/projects/{$this->task->project_id}/time")->assertNotFound();

        $this->authenticate($this->manager);
        $this->getJson("/api/v1/time-entries?from=2026-12-01&to=2026-12-07&user={$this->member->id}")->assertOk()->assertJsonCount(3, 'data');
        $this->deleteJson("/api/v1/time-entries/{$entry}")->assertNoContent();
        $this->getJson("/api/v1/projects/{$this->task->project_id}/time")->assertJsonPath('data.total_minutes', 27);
    }

    public function test_status_changes_appear_in_the_project_timeline(): void
    {
        $this->task->assignees()->attach($this->member);
        $this->authenticate($this->member);
        $this->patchJson("/api/v1/tasks/{$this->task->id}/status", ['status' => 'in_progress'])->assertOk();
        $this->getJson("/api/v1/projects/{$this->task->project_id}/activity")->assertOk()
            ->assertJsonPath('data.0.summary', 'moved Frame the deck from Not started to In progress')
            ->assertJsonPath('data.0.user', $this->member->name)
            ->assertJsonPath('data.0.task.id', $this->task->id);

        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->task->project->customer_account_id]);
        $this->authenticate($customer);
        $this->getJson("/api/v1/projects/{$this->task->project_id}/activity")->assertForbidden();
        $this->getJson('/api/v1/timer')->assertForbidden();
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
