<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\StaffActiveDay;
use App\Models\User;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class StaffActivityTest extends TestCase
{
    use RefreshDatabase;

    public function test_active_time_adds_up_only_while_the_person_is_working(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-16 15:00:00', 'UTC'));
        Sanctum::actingAs($crew = User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]));
        $beat = fn (bool $active) => $this->postJson('/api/v1/staff-activity', ['active' => $active])->assertNoContent();

        $beat(true);
        $this->travel(60)->seconds();
        $beat(true);
        $beat(true); // A second tab at the same moment adds nothing.
        $this->travel(60)->seconds();
        $beat(false);
        $this->travel(60)->seconds();
        $beat(false); // Still idle: counted once.
        $this->travel(60)->seconds();
        $beat(true);
        $this->travel(2)->hours(); // Laptop closed.
        $beat(true);

        $row = StaffActiveDay::sole();
        $this->assertSame([$crew->id, '2026-12-16', 60, 1], [$row->user_id, substr((string) $row->day, 0, 10), $row->active_seconds, $row->idle_count]);
        $this->getJson('/api/v1/profile/staff-activity')->assertOk()->assertExactJson(['data' => ['today' => 60, 'week' => 60, 'month' => 60]]);
        $this->postJson('/api/v1/staff-activity', [])->assertUnprocessable();
        $this->getJson('/api/v1/team/activity')->assertForbidden();
    }

    public function test_team_managers_see_everyones_time_for_a_period(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-16 15:00:00', 'UTC'));
        $crew = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Casey']);
        foreach (['2026-12-01' => 100, '2026-12-10' => 200, '2026-12-11' => 300] as $day => $seconds) {
            (new StaffActiveDay)->forceFill(['user_id' => $crew->id, 'day' => $day, 'active_seconds' => $seconds, 'idle_count' => 1])->save();
        }
        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::HR_MANAGE]]));
        $this->getJson('/api/v1/team/activity')->assertOk()->assertJsonPath('period.from', '2026-12-03')
            ->assertJsonPath('data.0.name', 'Casey')->assertJsonPath('data.0.active_seconds', 500)->assertJsonPath('data.0.days', 2)->assertJsonPath('data.0.idle_count', 2);
        $this->getJson('/api/v1/team/activity?from=2026-12-01&to=2026-12-01')->assertOk()->assertJsonPath('data.0.active_seconds', 100);
        $this->getJson('/api/v1/team/activity?from=2026-01-01&to=2026-12-01')->assertUnprocessable();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Customer]));
        $this->postJson('/api/v1/staff-activity', ['active' => true])->assertForbidden();
    }
}
