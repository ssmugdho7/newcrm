<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Appointment;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\User;
use App\Notifications\BookingMail;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class BookingTest extends TestCase
{
    use RefreshDatabase;

    private function authenticate(User $user): void
    {
        $this->app['auth']->forgetGuards();
        $this->withToken($user->createToken('feature-test')->plainTextToken);
    }

    private function guest(): void
    {
        $this->app['auth']->forgetGuards();
        $this->withoutToken();
    }

    /** Monday, March 1 2027, 10:00 Eastern. */
    private function monday(): CarbonImmutable
    {
        return CarbonImmutable::create(2027, 3, 1, 10, 0, 0, 'America/New_York');
    }

    private function at(string $local): string
    {
        return CarbonImmutable::parse($local, 'America/New_York')->utc()->toISOString();
    }

    /** @return array{0: User, 1: User, 2: int} the admin, the staff member who offers the service, and the service */
    private function setUpPage(): array
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        $provider = User::factory()->create(['role' => UserRole::Staff, 'name' => 'Pat Provider']);
        $gone = User::factory()->create(['role' => UserRole::Staff, 'disabled_at' => now()]);
        $this->authenticate($admin);
        $days = collect(range(1, 7))->map(fn (int $day): array => ['weekday' => $day, 'is_open' => $day !== 7, 'opens_at' => '08:00', 'closes_at' => '20:00'])->all();
        $this->putJson('/api/v1/booking/hours', ['days' => $days])->assertOk()->assertJsonCount(7, 'data');
        $service = $this->postJson('/api/v1/booking/services', [
            'name' => 'Free In-home Consultation', 'duration_minutes' => 60, 'buffer_before' => 60, 'buffer_after' => 30,
            'price_cents' => null, 'is_active' => true, 'staff_ids' => [$provider->id, $gone->id],
        ])->assertCreated()->json('data.id');
        $this->putJson('/api/v1/booking/settings', ['is_enabled' => true, 'intro' => 'Pick a time.', 'days_ahead' => 30, 'min_notice_hours' => 2])->assertOk();

        return [$admin, $provider, $service];
    }

    private function booking(int $service, int $staff, array $changes = []): array
    {
        return $changes + ['service_id' => $service, 'staff_id' => $staff, 'starts_at' => $this->at('2027-03-02 09:00'),
            'name' => 'Casey Customer', 'email' => 'Casey@Example.com', 'phone' => '555-0100', 'address' => '1 Oak St', 'description' => 'Kitchen remodel'];
    }

    public function test_the_page_is_off_until_turned_on_and_only_the_appointments_grant_sets_it_up(): void
    {
        $this->getJson('/api/v1/public/booking')->assertNotFound();
        $this->postJson('/api/v1/public/booking', [])->assertNotFound();

        $this->authenticate(User::factory()->create(['role' => UserRole::Staff]));
        $this->getJson('/api/v1/booking/settings')->assertForbidden();
        $this->postJson('/api/v1/booking/services', ['name' => 'X'])->assertForbidden();
        $this->authenticate(User::factory()->create(['role' => UserRole::Customer]));
        $this->putJson('/api/v1/booking/settings', ['is_enabled' => true])->assertForbidden();

        $this->authenticate(User::factory()->create(['role' => UserRole::Staff, 'permissions' => [Permissions::APPOINTMENTS_MANAGE]]));
        $this->getJson('/api/v1/booking/settings')->assertOk()->assertJsonPath('data.settings.is_enabled', false);
        $this->putJson('/api/v1/booking/hours', ['days' => [['weekday' => 1, 'is_open' => true, 'opens_at' => '17:00', 'closes_at' => '09:00']]])
            ->assertUnprocessable()->assertJsonValidationErrors('days.0.closes_at');
    }

    public function test_visitors_see_free_times_book_a_request_and_cannot_double_book(): void
    {
        $this->travelTo($this->monday());
        Notification::fake();
        [$admin, $provider, $service] = $this->setUpPage();
        $other = User::factory()->create(['role' => UserRole::Staff]);
        $account = CustomerAccount::factory()->create();
        User::factory()->create(['role' => UserRole::Customer, 'email' => 'casey@example.com', 'customer_account_id' => $account->id]);

        $this->guest();
        $this->getJson('/api/v1/public/booking')->assertOk()->assertJsonPath('data.intro', 'Pick a time.')
            ->assertJsonCount(1, 'data.services')->assertJsonCount(1, 'data.services.0.staff')->assertJsonPath('data.services.0.staff.0.name', 'Pat Provider');
        $days = collect($this->getJson("/api/v1/public/booking/availability?service={$service}&staff={$provider->id}")->assertOk()->json('data.days'))->keyBy('date');
        // Today starts two hours from now; a day runs 9:00 (opening + buffer) to 18:30 (visit and buffer end by 20:00). Sunday is closed.
        $this->assertSame($this->at('2027-03-01 12:00'), $days['2027-03-01']['slots'][0]);
        $this->assertCount(14, $days['2027-03-01']['slots']);
        $this->assertCount(20, $days['2027-03-02']['slots']);
        $this->assertSame($this->at('2027-03-02 18:30'), $days['2027-03-02']['slots'][19]);
        $this->assertFalse($days->has('2027-03-07'));
        $this->assertFalse($days->has('2027-04-01'));

        $this->postJson('/api/v1/public/booking', $this->booking($service, $other->id))->assertUnprocessable()->assertJsonValidationErrors('staff_id');
        $this->postJson('/api/v1/public/booking', $this->booking($service, $provider->id, ['starts_at' => $this->at('2027-03-02 09:15')]))
            ->assertUnprocessable()->assertJsonValidationErrors('starts_at');
        $this->postJson('/api/v1/public/booking', $this->booking($service, $provider->id, ['starts_at' => $this->at('2027-03-01 10:30')]))
            ->assertUnprocessable()->assertJsonValidationErrors('starts_at');
        $key = $this->postJson('/api/v1/public/booking', $this->booking($service, $provider->id))->assertCreated()->json('data.key');

        $visit = Appointment::query()->sole();
        $this->assertSame('requested', $visit->status);
        $this->assertTrue($visit->booked_online);
        $this->assertSame($account->id, $visit->customer_account_id);
        $this->assertSame('casey@example.com', $visit->contact_email);
        $this->assertSame([$provider->id], $visit->attendees()->pluck('users.id')->all());
        $this->assertFalse($visit->client_visible);
        Notification::assertSentOnDemand(BookingMail::class, fn (BookingMail $mail, array $channels, object $notifiable): bool => $mail->kind === 'requested'
            && array_key_exists('casey@example.com', $notifiable->routes['mail']));
        $this->assertEqualsCanonicalizing([$provider->id, $admin->id], CrmNotification::where('kind', 'appointment.requested')->pluck('user_id')->all());

        // The same time is gone; so are times whose buffer before overlaps the visit.
        $this->postJson('/api/v1/public/booking', $this->booking($service, $provider->id, ['email' => 'second@example.com']))
            ->assertUnprocessable()->assertJsonValidationErrors('starts_at');
        $slots = collect($this->getJson("/api/v1/public/booking/availability?service={$service}&staff={$provider->id}")->json('data.days'))->keyBy('date')['2027-03-02']['slots'];
        $this->assertNotContains($this->at('2027-03-02 10:30'), $slots);
        $this->assertContains($this->at('2027-03-02 11:00'), $slots);

        // A visitor gets five tries a minute.
        $this->postJson('/api/v1/public/booking', [])->assertTooManyRequests();
        $this->travel(2)->minutes();
        // A bot that fills the hidden field is told it worked, and nothing is saved.
        $this->postJson('/api/v1/public/booking', $this->booking($service, $provider->id, ['starts_at' => $this->at('2027-03-03 09:00'), 'company_fax' => 'spam']))
            ->assertCreated()->assertJsonPath('data.key', null);
        $this->assertSame(1, Appointment::query()->count());

        $this->getJson("/api/v1/public/bookings/{$key}")->assertOk()->assertJsonPath('data.status', 'requested')
            ->assertJsonPath('data.staff', 'Pat Provider')->assertJsonPath('data.can_cancel', true);
        $this->getJson('/api/v1/public/bookings/'.str_repeat('a', 40))->assertNotFound();
    }

    public function test_staff_confirm_or_the_customer_cancels_with_the_private_link(): void
    {
        $this->travelTo($this->monday());
        Notification::fake();
        [$admin, $provider, $service] = $this->setUpPage();
        $this->guest();
        $first = $this->postJson('/api/v1/public/booking', $this->booking($service, $provider->id))->assertCreated()->json('data.key');
        $second = $this->postJson('/api/v1/public/booking', $this->booking($service, $provider->id, ['starts_at' => $this->at('2027-03-03 09:00')]))->assertCreated()->json('data.key');
        [$one, $two] = Appointment::query()->orderBy('id')->get()->all();

        $this->authenticate(User::factory()->create(['role' => UserRole::Staff]));
        $this->postJson("/api/v1/appointments/{$one->id}/booking", ['decision' => 'confirm'])->assertNotFound();
        $this->authenticate($provider);
        $this->postJson("/api/v1/appointments/{$one->id}/booking", ['decision' => 'confirm', 'note' => 'See you then.'])->assertOk()->assertJsonPath('data.status', 'scheduled');
        $this->postJson("/api/v1/appointments/{$one->id}/booking", ['decision' => 'decline'])->assertUnprocessable();
        Notification::assertSentOnDemand(BookingMail::class, fn (BookingMail $mail): bool => $mail->kind === 'confirmed' && $mail->note === 'See you then.');
        $this->authenticate($admin);
        $this->postJson("/api/v1/appointments/{$two->id}/booking", ['decision' => 'decline'])->assertOk()->assertJsonPath('data.status', 'cancelled');

        $this->guest();
        $this->getJson("/api/v1/public/bookings/{$second}")->assertOk()->assertJsonPath('data.can_cancel', false);
        $this->postJson("/api/v1/public/bookings/{$first}/cancel", ['reason' => 'Plans changed'])->assertOk();
        $this->assertSame('cancelled', $one->fresh()->status);
        $this->assertStringContainsString('Plans changed', $one->fresh()->notes);
        $this->assertTrue(CrmNotification::where('kind', 'appointment.changed')->where('user_id', $provider->id)->where('title', 'like', '%cancelled by the customer')->exists());
        $this->postJson("/api/v1/public/bookings/{$first}/cancel")->assertUnprocessable();
    }
}
