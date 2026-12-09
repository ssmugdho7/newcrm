<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\User;
use App\Notifications\CrewUpdateMail;
use App\Support\PortalPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class CrewJobsTest extends TestCase
{
    use RefreshDatabase;

    public function test_crew_see_their_jobs_and_tell_the_customer_they_are_on_the_way(): void
    {
        Notification::fake();
        $this->travelTo('2026-12-04 15:00:00');
        $dispatcher = User::factory()->create(['role' => UserRole::Staff]);
        $crew = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Ana Crew']);
        $outsider = User::factory()->create(['role' => UserRole::Staff]);
        $account = CustomerAccount::factory()->create(['service_address' => '12 Elm St, Tampa']);
        $project = Project::factory()->create(['customer_account_id' => $account->id]);
        $project->members()->attach([$dispatcher->id, $crew->id]);
        $watcher = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);
        $billing = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id, 'portal_permissions' => [PortalPermissions::INVOICES]]);

        $this->authenticate($dispatcher);
        $this->postJson('/api/v1/appointments', [
            'title' => 'Gutters', 'starts_at' => '2026-12-04T17:00:00Z', 'ends_at' => '2026-12-04T19:00:00Z',
            'notify_client' => true, 'attendee_ids' => [$crew->id],
        ])->assertUnprocessable()->assertJsonValidationErrors('notify_client');
        $visit = $this->postJson('/api/v1/appointments', [
            'title' => 'Gutter install', 'service_type' => 'Install', 'starts_at' => '2026-12-04T17:00:00Z', 'ends_at' => '2026-12-04T19:00:00Z',
            'project_id' => $project->id, 'client_visible' => true, 'notify_client' => true, 'attendee_ids' => [$crew->id],
        ])->assertCreated()->assertJsonPath('data.service_type', 'Install')->assertJsonPath('data.notify_client', true)->json('data.id');
        $this->postJson('/api/v1/appointments', [
            'title' => 'Far away', 'starts_at' => '2026-12-20T17:00:00Z', 'ends_at' => '2026-12-20T18:00:00Z', 'attendee_ids' => [$crew->id],
        ])->assertCreated();

        // Only the crew's own visits for the coming week, with the customer's address to drive to.
        $this->authenticate($crew);
        $this->getJson('/api/v1/my-jobs')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.address', '12 Elm St, Tampa')->assertJsonPath('data.0.can_update', true);
        $this->authenticate($outsider);
        $this->getJson('/api/v1/my-jobs')->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/appointments/{$visit}/updates", ['kind' => 'arrived'])->assertNotFound();

        $this->authenticate($crew);
        $this->postJson("/api/v1/appointments/{$visit}/updates", ['kind' => 'on_the_way'])->assertUnprocessable()->assertJsonValidationErrors('eta_minutes');
        $this->postJson("/api/v1/appointments/{$visit}/updates", ['kind' => 'on_the_way', 'eta_minutes' => 20])
            ->assertCreated()->assertJsonPath('data.emailed', 1)->assertJsonPath('data.text', 'Ana Crew is on the way, about 20 minutes out');
        Notification::assertSentTo($watcher, CrewUpdateMail::class);
        Notification::assertNotSentTo($billing, CrewUpdateMail::class);
        $this->postJson("/api/v1/appointments/{$visit}/updates", ['kind' => 'on_the_way', 'eta_minutes' => 15])->assertUnprocessable();
        $this->assertSame(1, CrmNotification::where('user_id', $dispatcher->id)->where('kind', 'appointment.crew')->count());
        $this->assertTrue(ProjectActivity::where('project_id', $project->id)->where('action', 'crew.on_the_way')->exists());

        // The customer's portal shows the latest crew update on the visit.
        $this->authenticate($watcher);
        $this->getJson('/api/v1/portal/appointments')->assertJsonPath('data.0.crew_update.kind', 'on_the_way')
            ->assertJsonPath('data.0.crew_update.eta_minutes', 20);

        $this->authenticate($crew);
        $this->postJson("/api/v1/appointments/{$visit}/updates", ['kind' => 'arrived'])->assertCreated();
        $this->postJson("/api/v1/appointments/{$visit}/updates", ['kind' => 'finished', 'note' => 'All clean'])
            ->assertCreated()->assertJsonPath('data.emailed', 0);
        Notification::assertSentToTimes($watcher, CrewUpdateMail::class, 2);
        $this->getJson("/api/v1/appointments/{$visit}")->assertJsonPath('data.status', 'completed')->assertJsonCount(3, 'data.updates')
            ->assertJsonPath('data.updates.0.note', 'All clean');
        $this->postJson("/api/v1/appointments/{$visit}/updates", ['kind' => 'arrived'])->assertUnprocessable();
    }

    public function test_crew_updates_do_not_email_the_customer_unless_the_visit_says_so(): void
    {
        Notification::fake();
        $crew = User::factory()->create(['role' => UserRole::Staff]);
        $project = Project::factory()->create();
        $project->members()->attach($crew->id);
        User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $project->customer_account_id]);

        $this->authenticate($crew);
        $visit = $this->postJson('/api/v1/appointments', [
            'title' => 'Inspection', 'starts_at' => now()->addHour()->toISOString(), 'ends_at' => now()->addHours(2)->toISOString(), 'project_id' => $project->id,
        ])->assertCreated()->json('data.id');
        $this->postJson("/api/v1/appointments/{$visit}/updates", ['kind' => 'on_the_way', 'eta_minutes' => 10])->assertCreated()->assertJsonPath('data.emailed', 0);
        Notification::assertNothingSent();
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
