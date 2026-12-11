<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use App\Support\Permissions;
use App\Support\ProjectScope;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class ProjectScopeTest extends TestCase
{
    use RefreshDatabase;

    private const SCOPE = '<p>Kitchen remodel for the Lee family.</p><p>Day 1: Demolition</p><ul><li>Remove cabinets</li><li>Cap plumbing</li></ul>'
        .'<p>Step 3 &ndash; Rough plumbing</p><p>Move sink line &amp; vent</p><p>Day 31 - Final walkthrough</p>';

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    public function test_the_parser_reads_day_and_step_headings_with_their_details(): void
    {
        $parsed = ProjectScope::parse(self::SCOPE);
        $this->assertNull($parsed['error']);
        $this->assertSame([1, 3, 31], array_column($parsed['entries'], 'day'));
        $this->assertSame(['Day 1: Demolition', 'Day 3: Rough plumbing', 'Day 31: Final walkthrough'], array_column($parsed['entries'], 'name'));
        $this->assertSame("Remove cabinets\nCap plumbing", $parsed['entries'][0]['details']);
        $this->assertSame('Move sink line & vent', $parsed['entries'][1]['details']);
        // Prose without headings plans nothing, and impossible days are reported.
        $this->assertSame([], ProjectScope::parse('Replace the roof and gutters.')['entries']);
        $this->assertNotNull(ProjectScope::parse('Day 0: Too early')['error']);
        $this->assertNotNull(ProjectScope::parse('Day 400: Too late')['error']);
        $this->assertSame(ProjectScope::key('Day 1:  demolition'), ProjectScope::key('day 1: Demolition'));
    }

    public function test_managers_turn_the_scope_into_dated_tasks_and_a_second_run_adds_only_missing_days(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]);
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $project = Project::factory()->create(['scope_of_work' => self::SCOPE, 'starts_on' => '2027-01-30']);
        $project->members()->attach($member->id);
        $base = "/api/v1/projects/{$project->id}";

        $this->authenticate($member);
        $this->getJson("{$base}/scope")->assertOk()->assertJsonPath('data.source', 'scope_of_work')
            ->assertJsonPath('data.entries.1.date', '2027-02-01')->assertJsonPath('data.entries.1.task', null);
        $this->postJson("{$base}/scope-tasks")->assertForbidden();
        $this->authenticate($outsider);
        $this->getJson("{$base}/scope")->assertNotFound();
        $this->authenticate(User::factory()->create(['role' => UserRole::Customer]));
        $this->getJson("{$base}/scope")->assertForbidden();

        $this->authenticate($manager);
        $this->postJson("{$base}/scope-tasks")->assertOk()->assertJsonPath('data.created', 3)->assertJsonPath('data.skipped', 0)
            ->assertJsonPath('data.schedule.entries.2.task.status', 'not_started');
        $tasks = Task::where('project_id', $project->id)->orderBy('due_on')->get();
        $this->assertSame(['2027-01-30', '2027-02-01', '2027-03-01'], $tasks->map(fn (Task $task) => $task->due_on->toDateString())->all());
        $this->assertFalse($tasks[0]->client_visible);
        $this->assertStringContainsString('Cap plumbing', $tasks[0]->description);
        $this->assertDatabaseHas('project_activities', ['project_id' => $project->id, 'action' => 'scope.converted']);

        // Edited details keep the match; a new day is added; a removed task isn't brought back.
        $tasks[1]->moveToTrash($manager);
        $project->update(['scope_of_work' => str_replace('Cap plumbing', 'Cap gas and plumbing', self::SCOPE).'<p>Day 5: Cabinets</p>']);
        $this->postJson("{$base}/scope-tasks")->assertOk()->assertJsonPath('data.created', 1)->assertJsonPath('data.skipped', 3);
        $this->postJson("{$base}/scope-tasks")->assertOk()->assertJsonPath('data.created', 0);
        $this->assertSame(4, Task::withTrashed()->where('project_id', $project->id)->count());
    }

    public function test_conversion_explains_what_is_missing_and_waits_for_a_running_one(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]);
        $this->authenticate($manager);
        $project = Project::factory()->create(['summary' => 'Day 1: Tear off', 'starts_on' => null]);
        $base = "/api/v1/projects/{$project->id}/scope-tasks";

        // The summary is used when there is no scope of work.
        $this->getJson("/api/v1/projects/{$project->id}/scope")->assertOk()->assertJsonPath('data.source', 'summary');
        $this->postJson($base)->assertUnprocessable()->assertJsonValidationErrors('scope');
        $project->update(['summary' => 'Replace the roof.', 'starts_on' => '2027-02-01']);
        $this->postJson($base)->assertUnprocessable()->assertJsonValidationErrors('scope');

        $project->update(['scope_of_work' => 'Day 1: Tear off']);
        $lock = Cache::lock("project-scope-{$project->id}", 30);
        $lock->get();
        $this->postJson($base)->assertUnprocessable()->assertJsonPath('errors.scope.0', 'Another scope conversion is running. Please try again.');
        $lock->release();
        $this->postJson($base)->assertOk()->assertJsonPath('data.created', 1);
        $this->assertSame(0, Task::where('project_id', $project->id)->where('client_visible', true)->count());
    }

    public function test_staff_save_the_start_date_and_scope_and_customers_never_see_the_scope(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]);
        $project = Project::factory()->create(['client_visible' => true]);
        $this->authenticate($manager);
        $this->putJson("/api/v1/projects/{$project->id}", ['name' => $project->name, 'summary' => 'Roof', 'status' => 'planning', 'client_visible' => true,
            'starts_on' => '2027-03-01', 'scope_of_work' => "Day 1: Private crew notes\nGate code 4411"])
            ->assertOk()->assertJsonPath('data.starts_on', '2027-03-01');
        $this->putJson("/api/v1/projects/{$project->id}", ['name' => $project->name, 'summary' => 'Roof', 'status' => 'planning', 'client_visible' => true, 'starts_on' => '03/01/2027'])
            ->assertUnprocessable()->assertJsonValidationErrors('starts_on');

        $contact = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $project->customer_account_id]);
        $this->authenticate($contact);
        $this->getJson("/api/v1/portal/projects/{$project->id}")->assertOk()->assertDontSee('Gate code');
    }
}
