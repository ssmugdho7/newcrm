<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectPermit;
use App\Models\User;
use App\Support\Permissions;
use App\Support\ProjectCloseoutPdf;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectChangeOrdersTest extends TestCase
{
    use RefreshDatabase;

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    public function test_change_orders_go_from_draft_to_approved_or_void_and_only_managers_write_them(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PROJECTS_MANAGE]]);
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $project = Project::factory()->create();
        $project->members()->attach([$manager->id, $member->id]);
        $base = "/api/v1/projects/{$project->id}/change-orders";

        $this->authenticate($manager);
        $first = $this->postJson($base, ['title' => 'Add skylight', 'amount_cents' => 125000, 'schedule_days' => 2])
            ->assertCreated()->assertJsonPath('data.0.label', 'CO-001')->assertJsonPath('data.0.status', 'draft')->json('data.0');
        $credit = $this->postJson($base, ['title' => 'Skip gutter guards', 'amount_cents' => -30000])->assertCreated()->json('data.1');
        $this->assertSame('CO-002', $credit['label']);

        $this->authenticate($member);
        $this->getJson($base)->assertOk()->assertJsonCount(2, 'data');
        $this->postJson($base, ['title' => 'x', 'amount_cents' => 1])->assertForbidden();
        $this->authenticate($outsider);
        $this->getJson($base)->assertNotFound();
        $this->get("/api/v1/projects/{$project->id}/closeout-pdf")->assertNotFound();

        $this->authenticate($manager);
        $this->putJson("{$base}/{$first['id']}", ['title' => 'Add two skylights', 'amount_cents' => 240000, 'revision' => 1])->assertOk()->assertJsonPath('data.0.revision', 2);
        $this->putJson("{$base}/{$first['id']}", ['title' => 'Stale', 'amount_cents' => 1, 'revision' => 1])->assertUnprocessable()->assertJsonValidationErrors('revision');
        $this->postJson("{$base}/{$first['id']}/transition", ['action' => 'approve', 'revision' => 2])->assertUnprocessable()->assertJsonValidationErrors('approval_reference');
        $this->postJson("{$base}/{$first['id']}/transition", ['action' => 'approve', 'approval_reference' => 'Signed by Dana 12/10', 'revision' => 2])
            ->assertOk()->assertJsonPath('data.0.status', 'approved')->assertJsonPath('data.0.approved_by', $manager->name)
            ->assertJsonPath('meta.approved_cents', 240000)->assertJsonPath('meta.draft_count', 1);
        // Approved change orders are fixed: no edits, no deletes, only void.
        $this->putJson("{$base}/{$first['id']}", ['title' => 'Changed', 'amount_cents' => 1, 'revision' => 3])->assertUnprocessable();
        $this->deleteJson("{$base}/{$first['id']}", ['confirmation' => 'DELETE'])->assertUnprocessable();
        $this->postJson("{$base}/{$first['id']}/transition", ['action' => 'void', 'revision' => 3])->assertOk()->assertJsonPath('meta.approved_cents', 0);
        $this->deleteJson("{$base}/{$credit['id']}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSame(['change_order.added', 'change_order.added', 'change_order.approve', 'change_order.void', 'change_order.removed'],
            ProjectActivity::where('project_id', $project->id)->orderBy('id')->pluck('action')->all());
    }

    public function test_the_closeout_pdf_lists_permits_approved_change_orders_and_sign_offs(): void
    {
        $member = User::factory()->create(['role' => UserRole::Staff]);
        $project = Project::factory()->create(['name' => 'Harbor <Roof>', 'permit_required' => true]);
        $project->members()->attach($member->id);
        $permit = new ProjectPermit;
        $permit->forceFill(['project_id' => $project->id, 'permit_type' => 'Roofing', 'permit_number' => 'R-9', 'stage' => 'final_passed', 'final_passed_on' => '2026-12-01'])->save();
        $project->changeOrders()->create(['number' => 1, 'title' => 'Ridge vent', 'amount_cents' => 45000, 'status' => 'approved', 'approval_reference' => 'Email 12/2', 'approved_at' => now()]);
        $project->changeOrders()->create(['number' => 2, 'title' => 'Draft idea', 'amount_cents' => 999, 'status' => 'draft']);

        $html = ProjectCloseoutPdf::html($project->load('customerAccount'));
        $this->assertStringContainsString('Harbor &lt;Roof&gt;', $html);
        $this->assertStringContainsString('Every required permit has passed final inspection.', $html);
        $this->assertStringContainsString('Ridge vent', $html);
        $this->assertStringContainsString('$450.00', $html);
        $this->assertStringNotContainsString('Draft idea', $html);

        $this->authenticate($member);
        $this->get("/api/v1/projects/{$project->id}/closeout-pdf")->assertOk()->assertHeader('Content-Type', 'application/pdf')
            ->assertHeader('Content-Disposition', 'attachment; filename="closeout-harbor-roof.pdf"');
    }
}
