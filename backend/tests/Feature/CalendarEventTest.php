<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CalendarEvent;
use App\Models\CustomerAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CalendarEventTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    public function test_staff_keep_their_own_events_and_share_some_with_the_team(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Owen Owner', 'permissions' => []]);
        $colleague = User::factory()->create(['role' => UserRole::Staff, 'permissions' => []]);
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
        $range = '/api/v1/calendar-events?from=2027-03-01&to=2027-03-31';

        $this->as($owner);
        $this->postJson('/api/v1/calendar-events', ['title' => '', 'starts_at' => '2027-03-04T14:00:00Z'])->assertUnprocessable()->assertJsonValidationErrors('title');
        $this->postJson('/api/v1/calendar-events', ['title' => 'Dentist', 'starts_at' => '2027-03-04T14:00:00Z', 'ends_at' => '2027-03-04T13:00:00Z'])->assertUnprocessable()->assertJsonValidationErrors('ends_at');
        $this->postJson('/api/v1/calendar-events', ['title' => 'Dentist', 'starts_at' => '2027-03-04T14:00:00Z', 'color' => 'red'])->assertUnprocessable()->assertJsonValidationErrors('color');
        $private = $this->postJson('/api/v1/calendar-events', ['title' => ' Dentist ', 'starts_at' => '2027-03-04T14:00:00Z', 'ends_at' => '2027-03-04T15:00:00Z', 'color' => '#2F80ED'])
            ->assertCreated()->assertJsonPath('data.title', 'Dentist')->assertJsonPath('data.color', '#2f80ed')->assertJsonPath('data.is_public', false)
            ->assertJsonPath('data.mine', true)->assertJsonPath('data.can_edit', true)->json('data.id');
        $shared = $this->postJson('/api/v1/calendar-events', ['title' => 'Office closed', 'starts_at' => '2027-03-10T05:00:00Z', 'ends_at' => '2027-03-12T04:59:00Z', 'is_public' => true])
            ->assertCreated()->json('data.id');
        $this->postJson('/api/v1/calendar-events', ['title' => 'Next month', 'starts_at' => '2027-04-02T14:00:00Z'])->assertCreated();
        $this->getJson($range)->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.title', 'Dentist');
        // A shared event that started before the range still shows while it lasts.
        $this->getJson('/api/v1/calendar-events?from=2027-03-11&to=2027-03-11')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $shared);

        $this->as($colleague);
        $this->getJson($range)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Office closed')
            ->assertJsonPath('data.0.owner.name', 'Owen Owner')->assertJsonPath('data.0.can_edit', false);
        $this->getJson($range.'&mine=1')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/calendar-events/{$private}")->assertNotFound();
        $this->putJson("/api/v1/calendar-events/{$private}", ['title' => 'Mine now', 'starts_at' => '2027-03-04T14:00:00Z'])->assertNotFound();
        $this->putJson("/api/v1/calendar-events/{$shared}", ['title' => 'Open after all', 'starts_at' => '2027-03-10T05:00:00Z'])->assertForbidden();
        $this->deleteJson("/api/v1/calendar-events/{$shared}", ['confirmation' => 'DELETE'])->assertForbidden();

        $this->as($customer);
        $this->getJson($range)->assertForbidden();
        $this->postJson('/api/v1/calendar-events', ['title' => 'X', 'starts_at' => '2027-03-04T14:00:00Z'])->assertForbidden();

        $this->as($admin);
        $this->getJson($range)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.can_edit', true);
        $this->putJson("/api/v1/calendar-events/{$shared}", ['title' => 'Office closed (storm)', 'starts_at' => '2027-03-10T05:00:00Z', 'is_public' => true])
            ->assertOk()->assertJsonPath('data.title', 'Office closed (storm)')->assertJsonPath('data.ends_at', null);

        $this->as($owner);
        $this->deleteJson("/api/v1/calendar-events/{$private}", ['confirmation' => 'delete'])->assertUnprocessable();
        $this->deleteJson("/api/v1/calendar-events/{$private}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertSame(2, CalendarEvent::count());
    }
}
