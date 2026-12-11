<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CrmNotification;
use App\Models\TimeOffRequest;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TimeOffTest extends TestCase
{
    use RefreshDatabase;

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    private function ask(array $changes = []): array
    {
        return $changes + ['leave_type' => 'medical', 'subject' => 'Dentist', 'starts_at' => now()->addDays(3)->setTime(13, 0)->toISOString(),
            'ends_at' => now()->addDays(3)->setTime(17, 0)->toISOString(), 'reason' => 'Crown fitting'];
    }

    public function test_staff_ask_approvers_decide_and_only_the_right_people_see_it(): void
    {
        $crew = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Cody']);
        $office = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Olive']);
        $other = User::factory()->create(['role' => UserRole::Staff]);
        $approver = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::TIME_OFF_APPROVE]]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->authenticate($crew);
        $this->postJson('/api/v1/time-off', $this->ask(['ends_at' => now()->addDay()->toISOString()]))->assertUnprocessable()->assertJsonValidationErrors('ends_at');
        $this->postJson('/api/v1/time-off', $this->ask(['leave_type' => 'beach']))->assertUnprocessable()->assertJsonValidationErrors('leave_type');
        $id = $this->postJson('/api/v1/time-off', $this->ask(['recipient_ids' => [$office->id, $crew->id]]))->assertCreated()
            ->assertJsonPath('data.status', 'pending')->assertJsonPath('data.can_cancel', true)->assertJsonCount(1, 'data.recipients')->json('data.id');
        // Approvers and the people told are notified; the requester isn't.
        $this->assertEqualsCanonicalizing([$office->id, $approver->id, $admin->id], CrmNotification::where('kind', 'time_off.requested')->pluck('user_id')->all());

        $this->authenticate($office);
        $this->getJson('/api/v1/time-off?view=review')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.can_decide', false)->assertJsonPath('meta.can_approve', false);
        $this->postJson("/api/v1/time-off/{$id}/decision", ['action' => 'approve'])->assertForbidden();
        $this->authenticate($other);
        $this->getJson('/api/v1/time-off?view=review')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/time-off/{$id}/decision", ['action' => 'approve'])->assertNotFound();
        $this->postJson("/api/v1/time-off/{$id}/cancel")->assertNotFound();
        $this->authenticate(User::factory()->create(['role' => UserRole::Customer]));
        $this->getJson('/api/v1/time-off')->assertForbidden();

        $this->authenticate($approver);
        $this->postJson("/api/v1/time-off/{$id}/decision", ['action' => 'decline'])->assertUnprocessable()->assertJsonValidationErrors('note');
        $this->postJson("/api/v1/time-off/{$id}/decision", ['action' => 'approve', 'note' => 'Feel better'])->assertOk()
            ->assertJsonPath('data.status', 'approved')->assertJsonPath('data.reviewer.id', $approver->id);
        $this->postJson("/api/v1/time-off/{$id}/decision", ['action' => 'decline', 'note' => 'x'])->assertUnprocessable();
        $this->assertSame(2, CrmNotification::where('kind', 'time_off.approved')->count());
        $this->getJson('/api/v1/time-off?view=upcoming')->assertOk()->assertJsonPath('data.0.user.name', 'Cody');

        // An approved request that hasn't started can still be cancelled by its owner; approvers hear about it.
        $this->authenticate($crew);
        $this->postJson("/api/v1/time-off/{$id}/cancel")->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->postJson("/api/v1/time-off/{$id}/cancel")->assertUnprocessable();
        $this->assertTrue(CrmNotification::where('kind', 'time_off.cancelled')->where('user_id', $approver->id)->exists());
    }

    public function test_approvers_cannot_decide_their_own_request_but_an_administrator_can(): void
    {
        $approver = User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::TIME_OFF_APPROVE]]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->authenticate($approver);
        $own = $this->postJson('/api/v1/time-off', $this->ask())->assertCreated()->assertJsonPath('data.can_decide', false)->json('data.id');
        $this->postJson("/api/v1/time-off/{$own}/decision", ['action' => 'approve'])->assertUnprocessable()
            ->assertJsonPath('errors.action.0', 'Someone else has to decide your own request.');

        $this->authenticate($admin);
        $mine = $this->postJson('/api/v1/time-off', $this->ask(['leave_type' => 'vacation', 'subject' => 'Week off']))->assertCreated()->json('data.id');
        $this->postJson("/api/v1/time-off/{$mine}/decision", ['action' => 'approve'])->assertOk()->assertJsonPath('data.status', 'approved');
        $this->postJson("/api/v1/time-off/{$own}/decision", ['action' => 'decline', 'note' => 'Busy week'])->assertOk()->assertJsonPath('data.status', 'declined');

        // A request that already started can't be cancelled.
        $past = TimeOffRequest::query()->findOrFail($mine);
        $past->forceFill(['starts_at' => now()->subHour(), 'ends_at' => now()->addHour()])->save();
        $this->postJson("/api/v1/time-off/{$mine}/cancel")->assertUnprocessable();
    }
}
