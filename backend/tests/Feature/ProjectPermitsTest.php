<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectPermit;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectPermitsTest extends TestCase
{
    use RefreshDatabase;

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    /** @return array<string, mixed> */
    private function projectBody(Project $project, array $changes = []): array
    {
        return $changes + ['name' => $project->name, 'summary' => 'Work', 'status' => $project->status, 'client_visible' => false, 'member_ids' => $project->members()->pluck('users.id')->all()];
    }

    public function test_a_project_that_needs_a_permit_finishes_only_after_every_final_inspection_passes(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]);
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $project = Project::factory()->create(['status' => 'in_progress']);
        $project->members()->attach([$manager->id, $member->id]);
        $blocked = ProjectPermit::FINISH_BLOCKED;

        $this->authenticate($manager);
        $this->putJson("/api/v1/projects/{$project->id}", $this->projectBody($project, ['permit_required' => true]))->assertOk()->assertJsonPath('data.permit_required', true);
        // No permits yet: finishing is blocked, and switching "permit needed" off in the same save doesn't help.
        $this->putJson("/api/v1/projects/{$project->id}", $this->projectBody($project, ['status' => 'completed']))->assertUnprocessable()->assertJsonPath('errors.status.0', $blocked);
        $this->putJson("/api/v1/projects/{$project->id}", $this->projectBody($project, ['status' => 'completed', 'permit_required' => false]))->assertUnprocessable();

        $roof = $this->postJson("/api/v1/projects/{$project->id}/permits", ['permit_type' => 'Roofing', 'permit_number' => 'R-1', 'stage' => 'issued', 'issued_on' => '2026-11-02'])
            ->assertCreated()->assertJsonPath('meta.can_finish', false)->json('data.0');
        $this->postJson("/api/v1/projects/{$project->id}/permits", ['permit_type' => 'Electrical', 'stage' => 'final_passed', 'final_passed_on' => '2026-11-20'])
            ->assertCreated()->assertJsonPath('data.1.final_passed_on', '2026-11-20');
        $this->putJson("/api/v1/projects/{$project->id}", $this->projectBody($project, ['status' => 'completed']))->assertUnprocessable();

        // The member sees the permits but can't change them; an outsider can't see them.
        $this->authenticate($member);
        $this->getJson("/api/v1/projects/{$project->id}/permits")->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('meta.permit_required', true);
        $this->putJson("/api/v1/projects/{$project->id}/permits/{$roof['id']}", ['permit_type' => 'Roofing', 'stage' => 'final_passed', 'revision' => 1])->assertForbidden();
        $this->authenticate($outsider);
        $this->getJson("/api/v1/projects/{$project->id}/permits")->assertNotFound();

        $this->authenticate($manager);
        $this->putJson("/api/v1/projects/{$project->id}/permits/{$roof['id']}", ['permit_type' => 'Roofing', 'stage' => 'final_passed', 'revision' => 1])
            ->assertOk()->assertJsonPath('meta.can_finish', true)->assertJsonPath('data.0.revision', 2);
        $this->assertNotNull(ProjectPermit::find($roof['id'])->final_passed_on);
        $this->putJson("/api/v1/projects/{$project->id}/permits/{$roof['id']}", ['permit_type' => 'Roofing', 'stage' => 'final_passed', 'revision' => 1])
            ->assertUnprocessable()->assertJsonValidationErrors('revision');
        $this->assertTrue(ProjectActivity::where('project_id', $project->id)->where('action', 'permit.stage')->exists());

        $this->putJson("/api/v1/projects/{$project->id}", $this->projectBody($project, ['status' => 'completed']))->assertOk()->assertJsonPath('data.status', 'completed');

        $this->deleteJson("/api/v1/projects/{$project->id}/permits/{$roof['id']}", ['confirmation' => 'delete'])->assertUnprocessable();
        $this->deleteJson("/api/v1/projects/{$project->id}/permits/{$roof['id']}", ['confirmation' => 'DELETE'])->assertNoContent();
    }

    public function test_projects_without_a_permit_requirement_finish_freely_and_new_ones_cannot_start_finished(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $project = Project::factory()->create(['status' => 'in_progress']);
        $this->authenticate($admin);
        $this->putJson("/api/v1/projects/{$project->id}", $this->projectBody($project, ['status' => 'completed']))->assertOk();

        $this->postJson('/api/v1/projects', ['customer_account_id' => $project->customer_account_id, 'name' => 'New roof', 'summary' => 'x', 'status' => 'completed', 'client_visible' => false, 'permit_required' => true])
            ->assertUnprocessable()->assertJsonValidationErrors('status');
    }
}
