<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Announcement;
use App\Models\CustomerAccount;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AnnouncementTest extends TestCase
{
    use RefreshDatabase;

    private function as(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('t')->plainTextToken);
    }

    private function customer(): User
    {
        return User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => CustomerAccount::factory()->create()->id]);
    }

    private function announcement(string $name, bool $staff, bool $customers): Announcement
    {
        return Announcement::query()->create(['name' => $name, 'message' => "<p>{$name}</p>", 'show_to_staff' => $staff, 'show_to_customers' => $customers, 'author_name' => 'Olive Owner']);
    }

    public function test_only_administrators_write_announcements_and_messages_are_cleaned(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin, 'name' => 'Ada Admin']);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $existing = $this->announcement('Existing', true, false);

        foreach ([$staff, $this->customer()] as $user) {
            $this->as($user);
            $this->getJson('/api/v1/announcements/manage')->assertForbidden();
            $this->postJson('/api/v1/announcements', ['name' => 'X', 'message' => '<p>x</p>', 'show_to_staff' => true])->assertForbidden();
            $this->patchJson("/api/v1/announcements/{$existing->id}", ['name' => 'X', 'message' => '<p>x</p>', 'show_to_staff' => true])->assertForbidden();
            $this->deleteJson("/api/v1/announcements/{$existing->id}", ['confirmation' => 'DELETE'])->assertForbidden();
        }

        $this->as($admin);
        $this->postJson('/api/v1/announcements', ['name' => 'Nobody', 'message' => '<p>x</p>'])->assertUnprocessable()->assertJsonValidationErrors('show_to_staff');
        $this->postJson('/api/v1/announcements', ['name' => 'Empty', 'message' => '<script>x()</script>', 'show_to_staff' => true])->assertUnprocessable()->assertJsonValidationErrors('message');
        $id = $this->postJson('/api/v1/announcements', ['name' => ' Storm closure ', 'message' => '<p onclick="x()">Closed <b>today</b></p><script>x()</script>', 'show_to_customers' => true, 'show_author' => true])
            ->assertCreated()->assertJsonPath('data.name', 'Storm closure')->assertJsonPath('data.message', '<p>Closed <strong>today</strong></p>')
            ->assertJsonPath('data.author', 'Ada Admin')->assertJsonPath('data.show_to_staff', false)->json('data.id');
        $this->getJson('/api/v1/announcements/manage')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.id', $id);

        $this->deleteJson("/api/v1/announcements/{$id}")->assertUnprocessable();
        $this->deleteJson("/api/v1/announcements/{$id}", ['confirmation' => 'DELETE'])->assertNoContent();
        $this->assertDatabaseMissing('announcements', ['id' => $id]);
    }

    public function test_people_see_only_announcements_meant_for_them_until_they_dismiss_them(): void
    {
        $staffOnly = $this->announcement('Team meeting', true, false);
        $customersOnly = $this->announcement('Holiday hours', false, true);
        $both = $this->announcement('New office', true, true);
        $staff = User::factory()->create(['role' => UserRole::Staff]);
        $customer = $this->customer();
        $admin = User::factory()->create(['role' => UserRole::Admin]);

        $this->as($staff);
        $this->assertEqualsCanonicalizing([$staffOnly->id, $both->id], array_column($this->getJson('/api/v1/announcements')->assertOk()->json('data'), 'id'));
        $this->getJson("/api/v1/announcements/{$customersOnly->id}")->assertNotFound();
        $this->postJson("/api/v1/announcements/{$customersOnly->id}/dismiss")->assertNotFound();
        $this->getJson("/api/v1/announcements/{$staffOnly->id}")->assertOk()->assertJsonMissingPath('data.dismissals')->assertJsonPath('data.author', null);
        $this->postJson("/api/v1/announcements/{$staffOnly->id}/dismiss")->assertNoContent();
        $this->postJson("/api/v1/announcements/{$staffOnly->id}/dismiss")->assertNoContent();
        $this->assertSame([$both->id], array_column($this->getJson('/api/v1/announcements?unread=1')->json('data'), 'id'));
        $this->getJson("/api/v1/announcements/{$staffOnly->id}")->assertJsonPath('data.dismissed', true);

        $this->as($customer);
        $this->assertEqualsCanonicalizing([$customersOnly->id, $both->id], array_column($this->getJson('/api/v1/announcements?unread=1')->json('data'), 'id'));
        $this->getJson("/api/v1/announcements/{$staffOnly->id}")->assertNotFound();

        // Administrators can open any announcement, with its audience and dismissal count.
        $this->as($admin);
        $this->getJson("/api/v1/announcements/{$customersOnly->id}")->assertOk()->assertJsonPath('data.show_to_customers', true);
        $this->getJson("/api/v1/announcements/{$staffOnly->id}")->assertOk()->assertJsonPath('data.dismissals', 1);

        // Editing keeps dismissals; deleting removes them.
        $this->patchJson("/api/v1/announcements/{$staffOnly->id}", ['name' => 'Team meeting moved', 'message' => '<p>Now at 10</p>', 'show_to_staff' => true])->assertOk();
        $this->as($staff);
        $this->assertSame([$both->id], array_column($this->getJson('/api/v1/announcements?unread=1')->json('data'), 'id'));
        $staffOnly->delete();
        $this->assertDatabaseCount('announcement_dismissals', 0);
    }
}
