<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Alarm;
use App\Models\CrmNotification;
use App\Models\User;
use App\Notifications\CrmAlert;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AlarmTest extends TestCase
{
    use RefreshDatabase;

    private function payload(array $overrides = []): array
    {
        return array_replace([
            'title' => 'Check the crew schedule', 'note' => 'Text the crews any changes.', 'time' => '08:30', 'days' => [1, 2, 3, 4, 5],
            'timezone' => 'America/New_York', 'sound' => 'chime', 'email' => false, 'active' => true, 'task_id' => null,
        ], $overrides);
    }

    public function test_the_next_ring_follows_the_days_time_and_time_zone(): void
    {
        // Friday 2026-12-18 14:00 UTC = 9:00 AM in New York.
        $this->travelTo(CarbonImmutable::parse('2026-12-18 14:00:00', 'UTC'));
        $alarm = new Alarm(['time' => '08:30', 'days' => [1, 2, 3, 4, 5], 'timezone' => 'America/New_York', 'active' => true]);
        // 8:30 Friday has passed, so the next weekday is Monday the 21st, 13:30 UTC.
        $this->assertSame('2026-12-21 13:30:00', $alarm->nextAfter(now())->format('Y-m-d H:i:s'));
        $alarm->time = '17:00';
        $this->assertSame('2026-12-18 22:00:00', $alarm->nextAfter(now())->format('Y-m-d H:i:s'));
        $alarm->days = [6];
        $alarm->timezone = 'Asia/Dhaka';
        // Saturday 17:00 in Dhaka = 11:00 UTC.
        $this->assertSame('2026-12-19 11:00:00', $alarm->nextAfter(now())->format('Y-m-d H:i:s'));
        $alarm->active = false;
        $this->assertNull($alarm->nextAfter(now()));
    }

    public function test_staff_manage_only_their_own_alarms(): void
    {
        $owner = User::factory()->create(['role' => UserRole::Staff]);
        $other = User::factory()->create(['role' => UserRole::Admin]);
        $customer = User::factory()->create(['role' => UserRole::Customer]);

        Sanctum::actingAs($customer);
        $this->getJson('/api/v1/alarms')->assertForbidden();

        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/alarms', $this->payload(['time' => '25:00']))->assertUnprocessable()->assertJsonValidationErrors('time');
        $this->postJson('/api/v1/alarms', $this->payload(['days' => []]))->assertUnprocessable()->assertJsonValidationErrors('days');
        $this->postJson('/api/v1/alarms', $this->payload(['timezone' => 'Mars/Base']))->assertUnprocessable()->assertJsonValidationErrors('timezone');
        $this->postJson('/api/v1/alarms', $this->payload(['task_id' => 999]))->assertUnprocessable()->assertJsonValidationErrors('task_id');
        $id = $this->postJson('/api/v1/alarms', $this->payload(['days' => [5, 1, 3]]))->assertCreated()
            ->assertJsonPath('data.days', [1, 3, 5])->assertJsonPath('data.ringing', false)->json('data.id');
        $this->assertNotNull(Alarm::query()->find($id)->next_fire_at);

        // Even an administrator can't see or change someone else's alarm.
        Sanctum::actingAs($other);
        $this->getJson('/api/v1/alarms')->assertOk()->assertJsonCount(0, 'data');
        $this->putJson("/api/v1/alarms/{$id}", $this->payload())->assertNotFound();
        $this->deleteJson("/api/v1/alarms/{$id}")->assertNotFound();
        $this->postJson("/api/v1/alarms/{$id}/dismiss")->assertNotFound();

        Sanctum::actingAs($owner);
        $this->putJson("/api/v1/alarms/{$id}", $this->payload(['active' => false]))->assertOk()->assertJsonPath('data.next_fire_at', null);
        $this->deleteJson("/api/v1/alarms/{$id}")->assertNoContent();
        $this->assertDatabaseCount('alarms', 0);
    }

    public function test_a_due_alarm_rings_once_then_can_be_snoozed_or_dismissed(): void
    {
        Notification::fake();
        $this->travelTo(CarbonImmutable::parse('2026-12-18 13:00:00', 'UTC'));
        $owner = User::factory()->create(['role' => UserRole::Staff, 'email_notifications' => true]);
        Sanctum::actingAs($owner);
        $id = $this->postJson('/api/v1/alarms', $this->payload())->assertCreated()->json('data.id');

        $this->travelTo(CarbonImmutable::parse('2026-12-18 13:30:20', 'UTC'));
        $this->artisan('crm:fire-alarms')->assertSuccessful();
        $this->artisan('crm:fire-alarms')->assertSuccessful();
        $notice = CrmNotification::query()->where('kind', 'alarm.due')->sole();
        $this->assertSame([$owner->id, 'Alarm: Check the crew schedule', '/admin/alarms'], [$notice->user_id, $notice->title, $notice->url]);
        Notification::assertNothingSent();
        $this->assertSame('2026-12-21 13:30:00', Alarm::query()->find($id)->next_fire_at->format('Y-m-d H:i:s'));

        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonCount(1, 'alarms')->assertJsonPath('alarms.0.title', 'Check the crew schedule');
        $this->getJson('/api/v1/alarms')->assertJsonPath('data.0.ringing', true);
        $this->postJson("/api/v1/alarms/{$id}/snooze", ['minutes' => 7])->assertUnprocessable();
        $this->postJson("/api/v1/alarms/{$id}/snooze", ['minutes' => 10])->assertOk()->assertJsonPath('data.ringing', false);
        $this->getJson('/api/v1/notifications')->assertJsonCount(0, 'alarms');

        $this->travelTo(CarbonImmutable::parse('2026-12-18 13:41:00', 'UTC'));
        $this->artisan('crm:fire-alarms')->assertSuccessful();
        $this->assertSame(2, CrmNotification::query()->where('kind', 'alarm.due')->count());
        $this->getJson('/api/v1/notifications')->assertJsonCount(1, 'alarms');
        // After the snooze the regular schedule carries on.
        $this->assertSame('2026-12-21 13:30:00', Alarm::query()->find($id)->next_fire_at->format('Y-m-d H:i:s'));
        $this->postJson("/api/v1/alarms/{$id}/dismiss")->assertOk();
        $this->getJson('/api/v1/notifications')->assertJsonCount(0, 'alarms');

        // An alarm that also emails sends the bell notice by email.
        $this->putJson("/api/v1/alarms/{$id}", $this->payload(['email' => true]))->assertOk();
        $this->travelTo(CarbonImmutable::parse('2026-12-21 13:30:05', 'UTC'));
        $this->artisan('crm:fire-alarms')->assertSuccessful();
        Notification::assertSentTo($owner, CrmAlert::class);

        // A ring missed by hours (the server was down) moves on without ringing.
        $this->travelTo(CarbonImmutable::parse('2026-12-22 18:00:00', 'UTC'));
        $this->artisan('crm:fire-alarms')->assertSuccessful();
        $this->assertSame(3, CrmNotification::query()->where('kind', 'alarm.due')->count());
        $this->assertSame('2026-12-23 13:30:00', Alarm::query()->find($id)->next_fire_at->format('Y-m-d H:i:s'));
    }

    public function test_an_alarm_can_ring_with_your_own_sound(): void
    {
        Storage::fake('local');
        $owner = User::factory()->create(['role' => UserRole::Staff]);
        Sanctum::actingAs($owner);
        $this->postJson('/api/v1/alarms', $this->payload(['sound' => 'custom']))->assertUnprocessable()->assertJsonValidationErrors('sound');
        $id = $this->postJson('/api/v1/alarms', $this->payload())->assertCreated()->json('data.id');

        $this->post("/api/v1/alarms/{$id}/audio", ['audio' => UploadedFile::fake()->create('notes.pdf', 10, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('audio');
        $this->post("/api/v1/alarms/{$id}/audio", ['audio' => UploadedFile::fake()->create('Call James.mp3', 40, 'audio/mpeg')], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.sound', 'custom')->assertJsonPath('data.audio_name', 'Call James.mp3');
        $this->get("/api/v1/alarms/{$id}/audio")->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->putJson("/api/v1/alarms/{$id}", $this->payload(['sound' => 'custom']))->assertOk();

        Sanctum::actingAs(User::factory()->create(['role' => UserRole::Admin]));
        $this->get("/api/v1/alarms/{$id}/audio")->assertNotFound();
        $this->deleteJson("/api/v1/alarms/{$id}/audio")->assertNotFound();

        // Taking the sound off deletes the file and puts the alarm back on a built-in sound.
        Sanctum::actingAs($owner);
        $path = Alarm::query()->find($id)->audio_path;
        $this->deleteJson("/api/v1/alarms/{$id}/audio")->assertNoContent();
        Storage::disk('local')->assertMissing($path);
        $this->getJson('/api/v1/alarms')->assertJsonPath('data.0.sound', 'chime')->assertJsonPath('data.0.audio_name', null);
        $this->deleteJson("/api/v1/alarms/{$id}/audio")->assertNotFound();

        $this->post("/api/v1/alarms/{$id}/audio", ['audio' => UploadedFile::fake()->create('Again.mp3', 40, 'audio/mpeg')], ['Accept' => 'application/json'])->assertOk();
        $path = Alarm::query()->find($id)->audio_path;
        $this->deleteJson("/api/v1/alarms/{$id}")->assertNoContent();
        Storage::disk('local')->assertMissing($path);
    }
}
