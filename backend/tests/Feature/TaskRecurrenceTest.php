<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Project;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TaskRecurrenceTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_repeating_task_gets_a_fresh_copy_each_cycle_until_its_limit(): void
    {
        $this->travelTo('2027-01-10 08:00:00');
        $author = User::factory()->create(['role' => UserRole::Staff]);
        $helper = User::factory()->create(['role' => UserRole::Staff]);
        Sanctum::actingAs($author);

        $base = ['name' => 'Check the dumpster', 'status' => 'in_progress', 'client_visible' => false, 'due_on' => '2027-01-10', 'assignee_ids' => [$helper->id]];
        $this->postJson('/api/v1/tasks', $base + ['repeat_every' => 1])->assertJsonValidationErrors('repeat_unit');
        $this->postJson('/api/v1/tasks', $base + ['repeat_every' => 0, 'repeat_unit' => 'week'])->assertJsonValidationErrors('repeat_every');
        $id = $this->postJson('/api/v1/tasks', $base + ['repeat_every' => 1, 'repeat_unit' => 'week', 'repeat_cycles' => 2])
            ->assertCreated()->assertJsonPath('data.next_repeat_on', '2027-01-17T00:00:00.000000Z')->json('data.id');
        $item = new TaskChecklistItem;
        $item->forceFill(['task_id' => $id, 'body' => 'Photo of the bin', 'position' => 0, 'done_at' => now(), 'created_by' => $author->id])->save();

        $this->artisan('crm:recurring-tasks')->expectsOutput('Created 0 repeating task(s).');
        $this->travelTo('2027-01-17 05:30:00');
        $this->artisan('crm:recurring-tasks')->expectsOutput('Created 1 repeating task(s).');
        $this->artisan('crm:recurring-tasks')->expectsOutput('Created 0 repeating task(s).');

        $copy = Task::query()->where('recurring_parent_id', $id)->sole();
        $this->assertSame(['not_started', '2027-01-17', null], [$copy->status, $copy->due_on->toDateString(), $copy->repeat_every]);
        $this->assertSame([$helper->id], $copy->assignees()->pluck('users.id')->all());
        $this->assertNull($copy->checklistItems()->sole()->done_at, 'the checklist starts unticked');
        $this->assertDatabaseHas('crm_notifications', ['user_id' => $helper->id, 'kind' => 'task.assigned', 'url' => "/admin/tasks/{$copy->id}"]);

        // The scheduler was off for three weeks: one copy for the latest missed date, then the limit of 2 is reached.
        $this->travelTo('2027-02-08 05:30:00');
        $this->artisan('crm:recurring-tasks')->expectsOutput('Created 1 repeating task(s).');
        $this->assertSame('2027-02-07', Task::query()->where('recurring_parent_id', $id)->latest('id')->first()->due_on->toDateString());
        $original = Task::query()->findOrFail($id);
        $this->assertSame([2, null], [$original->repeat_count, $original->next_repeat_on]);
        $this->travelTo('2027-03-01 05:30:00');
        $this->artisan('crm:recurring-tasks')->expectsOutput('Created 0 repeating task(s).');
    }

    public function test_editing_the_rule_restarts_it_and_clearing_it_stops_it_and_trash_pauses_it(): void
    {
        $this->travelTo('2027-01-31 08:00:00');
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['projects.manage']]);
        $project = Project::factory()->create();
        Sanctum::actingAs($manager);
        $base = ['project_id' => $project->id, 'name' => 'Monthly invoice review', 'status' => 'not_started', 'client_visible' => false, 'due_on' => '2027-01-31'];
        $id = $this->postJson('/api/v1/tasks', $base + ['repeat_every' => 1, 'repeat_unit' => 'month'])->assertCreated()->json('data.id');
        $this->assertSame('2027-02-28', Task::findOrFail($id)->next_repeat_on->toDateString(), 'months never overflow');

        $edit = array_diff_key($base, ['project_id' => 1]);
        $this->putJson("/api/v1/tasks/{$id}", $edit + ['repeat_every' => 3, 'repeat_unit' => 'day'])->assertOk()->assertJsonPath('data.repeat_unit', 'day');
        $this->assertSame('2027-02-03', Task::findOrFail($id)->next_repeat_on->toDateString());
        // Leaving the rule out keeps it.
        $this->putJson("/api/v1/tasks/{$id}", $edit + ['name' => 'Invoice review'])->assertOk()->assertJsonPath('data.repeat_every', 3);

        $project->moveToTrash($manager);
        $this->travelTo('2027-02-03 06:00:00');
        $this->artisan('crm:recurring-tasks')->expectsOutput('Created 0 repeating task(s).');
        $project->restoreFromTrash();
        $this->artisan('crm:recurring-tasks')->expectsOutput('Created 1 repeating task(s).');
        $this->assertDatabaseHas('project_activities', ['project_id' => $project->id, 'action' => 'task.created']);

        $this->putJson("/api/v1/tasks/{$id}", $edit + ['repeat_every' => null])->assertOk()->assertJsonPath('data.next_repeat_on', null);
        $this->travelTo('2027-03-01 06:00:00');
        $this->artisan('crm:recurring-tasks')->expectsOutput('Created 0 repeating task(s).');
        $this->assertSame(1, DB::table('tasks')->where('recurring_parent_id', $id)->count());
    }
}
