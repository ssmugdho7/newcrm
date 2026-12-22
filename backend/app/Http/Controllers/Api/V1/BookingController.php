<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\BookingHour;
use App\Models\BookingPageSettings;
use App\Models\BookingService;
use App\Models\CompanyProfile;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\User;
use App\Notifications\BookingMail;
use App\Support\BookingSlots;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The public booking page (legacy Appointly). Visitors pick a service, a staff
 * member and a free time; the booking arrives as a "requested" appointment
 * that staff confirm or decline. Staff with the appointments grant set up
 * services, hours and the page.
 */
class BookingController extends Controller
{
    private const TIME = 'regex:/^([01]\d|2[0-3]):[0-5]\d$/';

    public function settings(): JsonResponse
    {
        Gate::authorize(Permissions::APPOINTMENTS_MANAGE);
        $hours = BookingHour::query()->orderBy('weekday')->get();

        return response()->json(['data' => [
            'settings' => BookingPageSettings::current()->present(),
            'services' => BookingService::query()->with('staff:id')->orderBy('sort_order')->orderBy('name')->get()
                ->map(fn (BookingService $service): array => $this->presentService($service) + [
                    'is_active' => $service->is_active, 'sort_order' => $service->sort_order,
                    'staff_ids' => $service->staff->pluck('id')->values(),
                ]),
            'hours' => [
                'company' => $this->week($hours->whereNull('user_id')),
                'staff' => $hours->whereNotNull('user_id')->groupBy('user_id')->map(fn ($rows) => $this->week($rows)),
            ],
            'staff' => User::query()->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')->orderBy('name')->get(['id', 'name']),
        ]]);
    }

    public function updateSettings(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::APPOINTMENTS_MANAGE);
        $input = $request->validate([
            'is_enabled' => ['required', 'boolean'],
            'intro' => ['nullable', 'string', 'max:2000'],
            'days_ahead' => ['required', 'integer', 'min:1', 'max:365'],
            'min_notice_hours' => ['required', 'integer', 'min:0', 'max:336'],
            'blocked_days' => ['sometimes', 'array', 'max:200'],
            'blocked_days.*' => ['date_format:Y-m-d', 'distinct'],
        ]);
        $settings = BookingPageSettings::current();
        $settings->fill(['blocked_days' => array_values(array_unique($input['blocked_days'] ?? []))] + $input);
        $settings->intro = filled($input['intro'] ?? null) ? trim($input['intro']) : null;
        $settings->save();

        return response()->json(['data' => $settings->present()]);
    }

    public function storeService(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::APPOINTMENTS_MANAGE);
        $input = $this->validatedService($request);
        $service = DB::transaction(function () use ($input): BookingService {
            $service = BookingService::query()->create($input);
            $service->staff()->sync($input['staff_ids']);

            return $service;
        });

        return response()->json(['data' => ['id' => $service->id]], 201);
    }

    public function updateService(Request $request, int $service): JsonResponse
    {
        Gate::authorize(Permissions::APPOINTMENTS_MANAGE);
        $record = BookingService::query()->findOrFail($service);
        $input = $this->validatedService($request);
        DB::transaction(function () use ($record, $input): void {
            $record->update($input);
            $record->staff()->sync($input['staff_ids']);
        });

        return response()->json(['data' => ['id' => $record->id]]);
    }

    public function destroyService(Request $request, int $service): Response
    {
        Gate::authorize(Permissions::APPOINTMENTS_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        // Booked appointments keep their time and title; they only lose the link to the service.
        BookingService::query()->findOrFail($service)->delete();

        return response()->noContent();
    }

    /** Replace the week for the company, or for one staff member (an empty week means they follow the company). */
    public function updateHours(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::APPOINTMENTS_MANAGE);
        $input = $request->validate([
            'user_id' => ['nullable', 'integer', Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])],
            'days' => [$request->filled('user_id') ? 'present' : 'required', 'array', 'max:7'],
            'days.*.weekday' => ['required', 'integer', 'between:1,7', 'distinct'],
            'days.*.is_open' => ['required', 'boolean'],
            'days.*.opens_at' => ['required', 'string', self::TIME],
            'days.*.closes_at' => ['required', 'string', self::TIME],
        ]);
        foreach ($input['days'] as $index => $day) {
            if ($day['is_open'] && $day['opens_at'] >= $day['closes_at']) {
                throw ValidationException::withMessages(["days.{$index}.closes_at" => 'Closing time must be after opening time.']);
            }
        }
        $owner = $input['user_id'] ?? null;
        DB::transaction(function () use ($owner, $input): void {
            BookingHour::query()->where('user_id', $owner)->when($owner === null, fn ($query) => $query->whereNull('user_id'))->delete();
            foreach ($input['days'] as $day) {
                BookingHour::query()->create(['user_id' => $owner] + $day);
            }
        });

        return response()->json(['data' => $this->week(BookingHour::query()->where('user_id', $owner)
            ->when($owner === null, fn ($query) => $query->whereNull('user_id'))->get())]);
    }

    /** Staff confirm or decline an online booking; the person who booked gets an email either way. */
    public function decide(Request $request, int $appointment): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'decision' => ['required', Rule::in(['confirm', 'decline'])],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
        $record = DB::transaction(function () use ($request, $appointment, $input): Appointment {
            $record = Appointment::query()->visibleTo($request->user())->with('attendees:id')->lockForUpdate()->findOrFail($appointment);
            abort_unless($record->editableBy($request->user()), 403);
            if ($record->status !== 'requested') {
                throw ValidationException::withMessages(['decision' => 'This booking was already answered.']);
            }
            $record->status = $input['decision'] === 'confirm' ? 'scheduled' : 'cancelled';
            $record->save();

            return $record;
        });
        if (filled($record->contact_email)) {
            Notification::route('mail', [$record->contact_email => $record->contact_name ?: $record->contact_email])
                ->notify((new BookingMail($record, $input['decision'] === 'confirm' ? 'confirmed' : 'declined', $input['note'] ?? null))->locale(User::languageOfEmail($record->contact_email)));
        }
        CrmNotification::send($record->attendees->pluck('id'), $request->user(), 'appointment.changed',
            $record->title.($record->status === 'scheduled' ? ' was confirmed' : ' was declined'), $this->when($record), "/admin/calendar?appointment={$record->id}");

        return response()->json(['data' => ['id' => $record->id, 'status' => $record->status]]);
    }

    public function publicShow(): JsonResponse
    {
        $settings = $this->enabledSettings();
        $services = BookingService::query()->where('is_active', true)->with('bookableStaff:id,name')
            ->orderBy('sort_order')->orderBy('name')->get()->filter(fn (BookingService $service): bool => $service->bookableStaff->isNotEmpty());

        return response()->json(['data' => [
            'company' => CompanyProfile::current()->name ?: config('app.name'),
            'intro' => $settings->intro,
            'time_zone' => BookingSlots::ZONE,
            'services' => $services->map(fn (BookingService $service): array => $this->presentService($service) + [
                'staff' => $service->bookableStaff->map(fn (User $user): array => ['id' => $user->id, 'name' => $user->name])->values(),
            ])->values(),
        ]]);
    }

    public function publicAvailability(Request $request): JsonResponse
    {
        $settings = $this->enabledSettings();
        $input = $request->validate(['service' => ['required', 'integer'], 'staff' => ['required', 'integer']]);
        [$service, $staff] = $this->pair((int) $input['service'], (int) $input['staff']);
        $days = (new BookingSlots($settings))->availability($service, $staff);

        return response()->json(['data' => ['days' => collect($days)->map(fn (array $slots, string $date): array => [
            'date' => $date, 'slots' => array_map(fn (CarbonImmutable $slot): string => $slot->toISOString(), $slots),
        ])->values()]]);
    }

    public function publicBook(Request $request): JsonResponse
    {
        $settings = $this->enabledSettings();
        $input = $request->validate([
            'service_id' => ['required', 'integer'],
            'staff_id' => ['required', 'integer'],
            'starts_at' => ['required', 'date'],
            'name' => ['required', 'string', 'max:190'],
            'email' => ['required', 'email:rfc', 'max:254'],
            'phone' => ['nullable', 'string', 'max:50'],
            'address' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:3000'],
            'company_fax' => ['nullable', 'string', 'max:255'],
        ]);
        $done = fn (?string $key): JsonResponse => response()->json(['data' => [
            'message' => 'Thank you. Your request was sent. We will email you once the team confirms it.', 'key' => $key,
        ]], 201);
        // Honeypot: people never see this field, so a value means a bot. Answer as if it worked.
        if (filled($input['company_fax'] ?? null)) {
            return $done(null);
        }
        [$service, $staff] = $this->pair((int) $input['service_id'], (int) $input['staff_id']);
        $start = CarbonImmutable::parse($input['starts_at'])->utc();
        $email = Str::lower(trim($input['email']));

        $appointment = Cache::lock("booking-staff-{$staff->id}", 15)->block(10, function () use ($settings, $service, $staff, $start, $input, $email): Appointment {
            if (! (new BookingSlots($settings))->isFree($service, $staff, $start)) {
                throw ValidationException::withMessages(['starts_at' => 'That time was just taken. Choose another time.']);
            }
            $customer = User::query()->where('role', UserRole::Customer->value)->where('email', $email)->value('customer_account_id');
            $lead = $customer === null ? Lead::query()->where('email', $email)->latest('id')->value('id') : null;

            return DB::transaction(function () use ($service, $staff, $start, $input, $email, $customer, $lead): Appointment {
                $appointment = new Appointment;
                $appointment->forceFill([
                    'title' => Str::limit($service->name.' – '.trim($input['name']), 150, ''),
                    'starts_at' => $start,
                    'ends_at' => $start->addMinutes($service->duration_minutes),
                    'location' => filled($input['address'] ?? null) ? trim($input['address']) : null,
                    'notes' => filled($input['description'] ?? null) ? trim($input['description']) : null,
                    'status' => 'requested',
                    'customer_account_id' => $customer,
                    'lead_id' => $lead,
                    'client_visible' => false,
                    'service_type' => Str::limit($service->name, 100, ''),
                    'created_by' => $staff->id,
                    'booking_service_id' => $service->id,
                    'booked_online' => true,
                    'contact_name' => trim($input['name']),
                    'contact_email' => $email,
                    'contact_phone' => filled($input['phone'] ?? null) ? trim($input['phone']) : null,
                    'public_key' => Str::random(40),
                ])->save();
                $appointment->attendees()->sync([$staff->id]);

                return $appointment;
            });
        });

        Notification::route('mail', [$email => $appointment->contact_name])
            ->notify((new BookingMail($appointment, 'requested'))->locale(User::languageOfEmail($email)));
        CrmNotification::send(array_unique([$staff->id, ...$this->managers()]), null, 'appointment.requested',
            "New booking request: {$service->name}", "{$appointment->contact_name} · {$this->when($appointment)} with {$staff->name}", "/admin/calendar?appointment={$appointment->id}");
        TelegramAlerts::notify('booking_requested', "Booking request: {$service->name}", "{$appointment->contact_name} · {$this->when($appointment)} with {$staff->name}",
            "/admin/calendar?appointment={$appointment->id}");

        return $done($appointment->public_key);
    }

    /** The person who booked sees their booking from the link in their email (also the legacy booking hash). */
    public function publicBooking(string $key): JsonResponse
    {
        $record = $this->byKey($key);

        return response()->json(['data' => [
            'title' => $record->service?->name ?? $record->title,
            'starts_at' => $record->starts_at->toISOString(),
            'ends_at' => $record->ends_at->toISOString(),
            'status' => $record->status,
            'staff' => $record->attendees->first()?->name,
            'location' => $record->location,
            'name' => $record->contact_name,
            'company' => CompanyProfile::current()->name ?: config('app.name'),
            'can_cancel' => $this->cancellable($record),
        ]]);
    }

    public function publicCancel(Request $request, string $key): JsonResponse
    {
        $input = $request->validate(['reason' => ['nullable', 'string', 'max:1000']]);
        $record = DB::transaction(function () use ($key, $input): Appointment {
            $record = $this->byKey($key, lock: true);
            if (! $this->cancellable($record)) {
                throw ValidationException::withMessages(['reason' => 'This booking can no longer be cancelled online. Please call us.']);
            }
            $line = 'Cancelled online by '.($record->contact_name ?: 'the customer').' on '.now(BookingSlots::ZONE)->format('M j, Y g:i A')
                .(filled($input['reason'] ?? null) ? ': '.trim($input['reason']) : '.');
            $record->forceFill(['status' => 'cancelled', 'notes' => Str::limit(trim(($record->notes ?? '')."\n\n".$line), 20000, '')])->save();

            return $record;
        });
        CrmNotification::send(array_unique([...$record->attendees->pluck('id')->all(), ...$this->managers()]), null, 'appointment.changed',
            "{$record->title} was cancelled by the customer", $this->when($record), "/admin/calendar?appointment={$record->id}");

        return response()->json(['data' => ['status' => 'cancelled']]);
    }

    private function enabledSettings(): BookingPageSettings
    {
        $settings = BookingPageSettings::current();
        abort_unless($settings->is_enabled, 404);

        return $settings;
    }

    /** @return array{0: BookingService, 1: User} an active service and a staff member who offers it */
    private function pair(int $service, int $staff): array
    {
        $record = BookingService::query()->where('is_active', true)->find($service);
        $person = $record?->bookableStaff()->whereKey($staff)->first();
        if ($record === null || $person === null) {
            throw ValidationException::withMessages(['staff_id' => 'Choose a service and a person who offers it.']);
        }

        return [$record, $person];
    }

    private function byKey(string $key, bool $lock = false): Appointment
    {
        return Appointment::query()->where('public_key', $key)->where('booked_online', true)
            ->with('attendees:id,name', 'service:id,name')->when($lock, fn ($query) => $query->lockForUpdate())->firstOrFail();
    }

    private function cancellable(Appointment $record): bool
    {
        return in_array($record->status, ['requested', 'scheduled'], true) && $record->starts_at->isFuture();
    }

    /** @return list<int> staff who see every appointment */
    private function managers(): array
    {
        return User::query()->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')->get()
            ->filter(fn (User $user): bool => $user->hasPermission(Permissions::APPOINTMENTS_MANAGE))->pluck('id')->values()->all();
    }

    /** @return array<string, mixed> */
    private function validatedService(Request $request): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'description' => ['nullable', 'string', 'max:3000'],
            'duration_minutes' => ['required', 'integer', 'min:15', 'max:720'],
            'buffer_before' => ['required', 'integer', 'min:0', 'max:240'],
            'buffer_after' => ['required', 'integer', 'min:0', 'max:240'],
            'price_cents' => ['nullable', 'integer', 'min:0', 'max:100000000'],
            'is_active' => ['required', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:1000'],
            'staff_ids' => ['present', 'array', 'max:100'],
            'staff_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])],
        ]);
        $input['name'] = trim($input['name']);
        $input['description'] = filled($input['description'] ?? null) ? trim($input['description']) : null;

        return $input;
    }

    /** @return array<string, mixed> */
    private function presentService(BookingService $service): array
    {
        return [
            'id' => $service->id,
            'name' => $service->name,
            'description' => $service->description,
            'duration_minutes' => $service->duration_minutes,
            'buffer_before' => $service->buffer_before,
            'buffer_after' => $service->buffer_after,
            'price_cents' => $service->price_cents,
        ];
    }

    /** @return list<array{weekday: int, is_open: bool, opens_at: string, closes_at: string}> */
    private function week(iterable $rows): array
    {
        return collect($rows)->sortBy('weekday')->map(fn (BookingHour $hour): array => [
            'weekday' => $hour->weekday, 'is_open' => $hour->is_open, 'opens_at' => $hour->opens_at, 'closes_at' => $hour->closes_at,
        ])->values()->all();
    }

    private function when(Appointment $appointment): string
    {
        return $appointment->starts_at->setTimezone(BookingSlots::ZONE)->format('D, M j \a\t g:i A');
    }
}
