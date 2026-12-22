<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\Project;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class FollowUpTest extends TestCase
{
    use RefreshDatabase;

    private User $staff;

    private User $colleague;

    private User $outsider;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-04 15:00:00');
        $this->staff = User::factory()->create(['role' => UserRole::Staff]);
        $this->colleague = User::factory()->create(['role' => UserRole::Staff]);
        $this->outsider = User::factory()->create(['role' => UserRole::Staff]);
        $this->project = Project::factory()->create();
        $this->project->members()->attach([$this->staff->id, $this->colleague->id]);
    }

    public function test_a_video_call_link_reaches_the_crew_and_the_customer(): void
    {
        $this->authenticate($this->staff);
        $visit = ['title' => 'Design call', 'starts_at' => now()->addDay()->toISOString(), 'ends_at' => now()->addDay()->addHour()->toISOString(), 'project_id' => $this->project->id, 'client_visible' => true];
        foreach (['http://meet.example.test/a', 'javascript:alert(1)', 'a call'] as $url) {
            $this->postJson('/api/v1/appointments', $visit + ['meeting_url' => $url])->assertUnprocessable()->assertJsonValidationErrors('meeting_url');
        }
        $this->postJson('/api/v1/appointments', $visit + ['meeting_url' => 'https://meet.example.test/abc'])->assertCreated()->assertJsonPath('data.meeting_url', 'https://meet.example.test/abc');
        $this->authenticate(User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->project->customer_account_id]));
        $this->getJson('/api/v1/portal/appointments')->assertOk()->assertJsonPath('data.0.meeting_url', 'https://meet.example.test/abc');
    }

    public function test_appointments_are_private_to_attendees_and_notify_them(): void
    {
        $this->authenticate($this->staff);
        $id = $this->postJson('/api/v1/appointments', [
            'title' => 'Countertop measure',
            'starts_at' => '2026-12-08T14:00:00Z',
            'ends_at' => '2026-12-08T15:00:00Z',
            'project_id' => $this->project->id,
            'client_visible' => true,
            'attendee_ids' => [$this->staff->id, $this->colleague->id],
        ])->assertCreated()->assertJsonPath('data.customer.id', $this->project->customer_account_id)->json('data.id');

        $this->assertSame(1, CrmNotification::where('user_id', $this->colleague->id)->where('kind', 'appointment.invited')->count());
        $this->assertSame(0, CrmNotification::where('user_id', $this->staff->id)->count());

        $this->authenticate($this->outsider);
        $this->getJson('/api/v1/appointments?from=2026-12-01&to=2026-12-31')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/appointments/{$id}")->assertNotFound();
        $this->postJson('/api/v1/appointments', [
            'title' => 'Sneaky', 'starts_at' => '2026-12-08T14:00:00Z', 'ends_at' => '2026-12-08T15:00:00Z', 'project_id' => $this->project->id,
        ])->assertUnprocessable()->assertJsonValidationErrors('project_id');

        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['appointments.manage']]);
        $this->authenticate($manager);
        $this->getJson('/api/v1/appointments?from=2026-12-01&to=2026-12-31')->assertJsonCount(1, 'data')->assertJsonPath('data.0.can_edit', true);

        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->project->customer_account_id]);
        $other = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $this->authenticate($customer);
        $this->getJson('/api/v1/portal/appointments')->assertOk()->assertJsonPath('data.0.title', 'Countertop measure')->assertJsonMissingPath('data.0.notes');
        $this->getJson('/api/v1/appointments?from=2026-12-01&to=2026-12-31')->assertForbidden();
        $this->authenticate($other);
        $this->getJson('/api/v1/portal/appointments')->assertJsonCount(0, 'data');

        $this->authenticate($this->colleague);
        $this->putJson("/api/v1/appointments/{$id}", [
            'title' => 'Countertop measure', 'starts_at' => '2026-12-09T14:00:00Z', 'ends_at' => '2026-12-09T15:00:00Z',
            'project_id' => $this->project->id, 'status' => 'scheduled', 'attendee_ids' => [$this->staff->id, $this->colleague->id],
        ])->assertOk();
        $this->assertSame(1, CrmNotification::where('user_id', $this->staff->id)->where('kind', 'appointment.changed')->count());
    }

    public function test_reminders_come_due_once_and_respect_record_visibility(): void
    {
        $lead = Lead::factory()->create(['created_by' => $this->staff->id]);
        $this->authenticate($this->staff);
        $this->postJson('/api/v1/reminders', ['subject_type' => 'lead', 'subject_id' => $lead->id, 'remind_at' => '2026-12-04T16:00:00Z', 'note' => 'Call back about deck', 'user_id' => $this->outsider->id])
            ->assertUnprocessable()->assertJsonValidationErrors('user_id');
        $id = $this->postJson('/api/v1/reminders', ['subject_type' => 'lead', 'subject_id' => $lead->id, 'remind_at' => '2026-12-04T16:00:00Z', 'note' => 'Call back about deck'])
            ->assertCreated()->assertJsonPath('data.subject.name', $lead->name)->assertJsonPath('data.due', false)->json('data.id');

        $this->authenticate($this->outsider);
        $this->postJson('/api/v1/reminders', ['subject_type' => 'lead', 'subject_id' => $lead->id, 'remind_at' => '2026-12-05T10:00:00Z', 'note' => 'x'])->assertNotFound();
        $this->patchJson("/api/v1/reminders/{$id}", ['done' => true])->assertNotFound();

        $this->artisan('crm:send-reminders')->assertSuccessful();
        $this->assertSame(0, CrmNotification::count());
        $this->travelTo('2026-12-04 16:01:00');
        $this->artisan('crm:send-reminders')->assertSuccessful();
        $this->artisan('crm:send-reminders')->assertSuccessful();
        $this->assertSame(1, CrmNotification::where('user_id', $this->staff->id)->where('kind', 'reminder.due')->count());

        $this->authenticate($this->staff);
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonPath('unread', 1)->assertJsonPath('data.0.url', "/admin/leads/{$lead->id}");
        $this->postJson('/api/v1/notifications/read')->assertOk()->assertJsonPath('unread', 0);
        $this->getJson('/api/v1/reminders')->assertJsonPath('data.0.due', true);
        $this->patchJson("/api/v1/reminders/{$id}", ['done' => true])->assertOk()->assertJsonPath('data.done', true);
        $this->getJson('/api/v1/reminders')->assertJsonCount(0, 'data');
    }

    public function test_one_form_reminds_several_people_who_can_see_the_record(): void
    {
        $lead = Lead::factory()->create(['created_by' => $this->staff->id]);
        $lead->assignees()->attach($this->colleague);
        $body = ['subject_type' => 'lead', 'subject_id' => $lead->id, 'remind_at' => '2026-12-04T16:00:00Z', 'note' => 'Call back'];
        $this->authenticate($this->staff);
        // One person who can't see the lead stops the whole request, so nobody is left half reminded.
        $this->postJson('/api/v1/reminders', $body + ['user_ids' => [$this->staff->id, $this->outsider->id]])->assertUnprocessable()->assertJsonValidationErrors('user_ids');
        $this->assertDatabaseCount('reminders', 0);
        $this->postJson('/api/v1/reminders', $body + ['user_ids' => [$this->staff->id, $this->colleague->id]])->assertCreated()->assertJsonPath('meta.created', 2);
        $this->assertEqualsCanonicalizing([$this->staff->id, $this->colleague->id], DB::table('reminders')->pluck('user_id')->map(intval(...))->all());

        // Ticking yours off leaves the other person's open.
        $mine = DB::table('reminders')->where('user_id', $this->staff->id)->value('id');
        $this->patchJson("/api/v1/reminders/{$mine}", ['done' => true])->assertOk();
        $this->authenticate($this->colleague);
        $this->getJson('/api/v1/reminders')->assertJsonCount(1, 'data');
    }

    public function test_call_logs_follow_lead_visibility(): void
    {
        $lead = Lead::factory()->create(['created_by' => $this->staff->id]);
        $this->authenticate($this->staff);
        $call = $this->postJson('/api/v1/call-logs', ['subject_type' => 'lead', 'subject_id' => $lead->id, 'direction' => 'outbound', 'outcome' => 'voicemail', 'duration_minutes' => 2])
            ->assertCreated()->assertJsonPath('data.can_delete', true)->json('data.id');
        $this->postJson('/api/v1/call-logs', ['subject_type' => 'project', 'subject_id' => $this->project->id, 'direction' => 'outbound', 'outcome' => 'answered'])
            ->assertUnprocessable();

        $this->authenticate($this->outsider);
        $this->getJson("/api/v1/call-logs?subject_type=lead&subject_id={$lead->id}")->assertNotFound();
        $this->deleteJson("/api/v1/call-logs/{$call}")->assertNotFound();

        $lead->assignees()->attach($this->outsider);
        $this->getJson("/api/v1/call-logs?subject_type=lead&subject_id={$lead->id}")->assertOk()->assertJsonPath('data.0.can_delete', false);
        $this->deleteJson("/api/v1/call-logs/{$call}")->assertForbidden();
    }

    public function test_assignments_and_comments_notify_the_people_involved(): void
    {
        $manager = User::factory()->create(['role' => UserRole::Staff, 'permissions' => ['projects.manage']]);
        $this->authenticate($manager);
        $task = $this->postJson('/api/v1/tasks', ['project_id' => $this->project->id, 'name' => 'Set cabinets', 'status' => 'not_started', 'client_visible' => false, 'assignee_ids' => [$this->staff->id]])
            ->assertCreated()->json('data.id');
        $this->assertSame(1, CrmNotification::where('user_id', $this->staff->id)->where('kind', 'task.assigned')->count());

        $this->authenticate($this->colleague);
        $this->postJson("/api/v1/tasks/{$task}/comments", ['body' => 'Hinges are in the van'])->assertCreated();
        $this->assertSame(1, CrmNotification::where('user_id', $this->staff->id)->where('kind', 'task.comment')->count());
        $this->assertSame(0, CrmNotification::where('user_id', $this->colleague->id)->count());

        $this->authenticate($this->customerUser());
        $this->getJson('/api/v1/notifications')->assertForbidden();
    }

    private function customerUser(): User
    {
        return User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $this->project->customer_account_id]);
    }

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }
}
