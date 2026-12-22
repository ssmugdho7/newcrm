<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Project;
use App\Models\User;
use App\Models\Vendor;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ProjectVendorsTest extends TestCase
{
    use RefreshDatabase;

    private function vendor(string $name, bool $active = true): Vendor
    {
        $vendor = new Vendor;
        $vendor->forceFill(['type' => 'subcontractor', 'name' => $name, 'trade' => 'Roofing', 'active' => $active,
            'created_by' => User::factory()->create(['role' => UserRole::Admin])->id])->save();

        return $vendor;
    }

    public function test_purchasing_staff_put_subcontractors_on_projects_they_can_see(): void
    {
        $buyer = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE, Permissions::PROJECTS_MANAGE]]);
        $member = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_VIEW]]);
        $outsider = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::PURCHASING_MANAGE]]);
        $crew = User::factory()->create(['role' => UserRole::Staff]);
        $project = Project::factory()->create();
        $project->members()->attach([$member->id, $crew->id]);
        $ace = $this->vendor('Ace Roofing');
        $old = $this->vendor('Old Paint', false);

        Sanctum::actingAs($buyer);
        $this->postJson("/api/v1/projects/{$project->id}/vendors", ['vendor_id' => $old->id])->assertJsonValidationErrors('vendor_id');
        $link = $this->postJson("/api/v1/projects/{$project->id}/vendors", ['vendor_id' => $ace->id, 'scope' => 'Tear-off and shingles'])
            ->assertCreated()->assertJsonPath('data.trade', 'Roofing')->assertJsonPath('data.vendor.name', 'Ace Roofing')->json('data.id');
        $this->postJson("/api/v1/projects/{$project->id}/vendors", ['vendor_id' => $ace->id])->assertJsonValidationErrors('vendor_id');
        $this->patchJson("/api/v1/projects/{$project->id}/vendors/{$link}", ['trade' => 'Roof', 'scope' => 'Shingles only'])->assertOk()->assertJsonPath('data.scope', 'Shingles only');
        $this->getJson("/api/v1/vendors/{$ace->id}")->assertOk()->assertJsonPath('data.projects.0.id', $project->id)->assertJsonPath('data.projects.0.trade', 'Roof');
        $this->assertDatabaseHas('project_activities', ['project_id' => $project->id, 'action' => 'vendor.added']);

        Sanctum::actingAs($member);
        $this->getJson("/api/v1/projects/{$project->id}/vendors")->assertOk()->assertJsonCount(1, 'data');
        $this->patchJson("/api/v1/projects/{$project->id}/vendors/{$link}", ['scope' => 'x'])->assertForbidden();

        // Not on the project: purchasing access alone doesn't open it. Project members without purchasing access can't read it.
        Sanctum::actingAs($outsider);
        $this->getJson("/api/v1/projects/{$project->id}/vendors")->assertNotFound();
        Sanctum::actingAs($crew);
        $this->getJson("/api/v1/projects/{$project->id}/vendors")->assertForbidden();

        Sanctum::actingAs($buyer);
        $this->deleteJson("/api/v1/projects/{$project->id}/vendors/{$link}")->assertJsonValidationErrors('confirmation');
        $this->deleteJson("/api/v1/projects/{$project->id}/vendors/{$link}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseCount('project_vendors', 0);
    }

    public function test_several_companies_join_a_project_at_once(): void
    {
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $project = Project::factory()->create();
        $url = "/api/v1/projects/{$project->id}/vendors";
        [$ace, $bay, $old] = [$this->vendor('Ace Roofing'), $this->vendor('Bay Gutters'), $this->vendor('Old Paint', false)];
        $this->postJson($url, [])->assertJsonValidationErrors('vendor_id');
        $this->postJson($url, ['vendor_ids' => []])->assertJsonValidationErrors('vendor_ids');
        $this->postJson($url, ['vendor_ids' => [$ace->id, $old->id]])->assertJsonValidationErrors('vendor_ids.1');
        $this->postJson($url, ['vendor_ids' => [$ace->id, $bay->id], 'scope' => 'Back of the house'])->assertCreated()->assertJsonPath('meta.added', 2);
        $this->assertSame(['Ace Roofing', 'Bay Gutters'], collect($this->getJson($url)->json('data'))->pluck('vendor.name')->sort()->values()->all());
        $this->assertDatabaseCount('project_activities', 2);
        // One already there stops the whole request.
        $this->postJson($url, ['vendor_ids' => [$bay->id, $this->vendor('Cole Tile')->id]])->assertJsonValidationErrors('vendor_ids');
        $this->assertDatabaseCount('project_vendors', 2);
    }
}
