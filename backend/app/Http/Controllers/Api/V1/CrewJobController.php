<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\AppointmentUpdate;
use App\Models\CrmNotification;
use App\Models\ProjectActivity;
use App\Models\User;
use App\Notifications\CrewUpdateMail;
use App\Support\CustomerMail;
use App\Support\PortalPermissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Crew jobs, from the legacy Employee Tracker: each staff member's visits for today and the
 * coming week, and the "on my way", "arrived" and "done" updates they post from the field.
 */
class CrewJobController extends Controller
{
    /** The signed-in staff member's visits, from the start of today (New York) for the next week. */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $input = $request->validate(['days' => ['sometimes', 'integer', 'min:1', 'max:31']]);
        $from = CarbonImmutable::now('America/New_York')->startOfDay();
        $to = $from->addDays((int) ($input['days'] ?? 7));

        $rows = Appointment::query()
            ->whereHas('attendees', fn ($attendee) => $attendee->whereKey($user->id))
            ->where('status', '!=', 'cancelled')
            ->where('ends_at', '>', $from->utc())->where('starts_at', '<', $to->utc())
            ->with(['attendees:id,name', 'customer:id,name,phone,service_address', 'project:id,name', 'lead:id,name,phone',
                'updates' => fn ($updates) => $updates->with('user:id,name')->limit(10)])
            ->orderBy('starts_at')->orderBy('id')->limit(200)->get();

        return response()->json(['data' => $rows->map(fn (Appointment $a): array => self::present($a, $user))]);
    }

    public function store(Request $request, int $appointment): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $input = $request->validate([
            'kind' => ['required', Rule::in(AppointmentUpdate::KINDS)],
            'eta_minutes' => ['nullable', 'required_if:kind,on_the_way', 'integer', 'min:1', 'max:480'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        [$visit, $update] = DB::transaction(function () use ($user, $appointment, $input): array {
            $visit = Appointment::query()->visibleTo($user)->with('attendees:id')->lockForUpdate()->findOrFail($appointment);
            abort_unless($visit->editableBy($user), 403);
            if ($visit->status !== 'scheduled') {
                throw ValidationException::withMessages(['kind' => 'This visit is already '.$visit->status.'.']);
            }
            $last = $visit->updates()->first();
            if ($last && $last->kind === $input['kind'] && $last->created_at->greaterThan(now()->subMinutes(2))) {
                throw ValidationException::withMessages(['kind' => 'That update was just sent. Wait a couple of minutes before sending it again.']);
            }
            $update = new AppointmentUpdate;
            $update->forceFill([
                'appointment_id' => $visit->id, 'user_id' => $user->id, 'kind' => $input['kind'],
                'eta_minutes' => $input['kind'] === 'on_the_way' ? (int) $input['eta_minutes'] : null,
                'note' => isset($input['note']) ? trim($input['note']) ?: null : null, 'emailed' => 0,
            ])->save();
            if ($input['kind'] === 'finished') {
                $visit->status = 'completed';
                $visit->save();
            }
            $update->setRelation('user', $user);
            ProjectActivity::record($visit->project_id, $user, 'crew.'.$input['kind'], $update->sentence().": {$visit->title}");

            // Customers hear only "on the way" and "arrived", and only when the visit says so.
            if ($visit->notify_client && $visit->customer_account_id !== null && $input['kind'] !== 'finished') {
                $recipients = CustomerMail::recipients($visit->customer_account_id, PortalPermissions::PROJECTS);
                Notification::send($recipients, new CrewUpdateMail($update));
                $update->forceFill(['emailed' => $recipients->count()])->save();
            }

            return [$visit, $update];
        });

        $others = $visit->attendees->pluck('id')->push($visit->created_by)->unique()->values()->all();
        CrmNotification::send($others, $user, 'appointment.crew', $update->sentence(), $visit->title, "/admin/calendar?appointment={$visit->id}");

        return response()->json(['data' => self::presentUpdate($update)], 201);
    }

    /** @return array<string, mixed> */
    public static function present(Appointment $a, User $viewer): array
    {
        return [
            'id' => $a->id,
            'title' => $a->title,
            'service_type' => $a->service_type,
            'starts_at' => $a->starts_at->toISOString(),
            'ends_at' => $a->ends_at->toISOString(),
            'location' => $a->location,
            'meeting_url' => $a->meeting_url,
            // Where to drive: the visit's own location, else the customer's service address.
            'address' => $a->location ?: $a->customer?->service_address,
            'notes' => $a->notes,
            'status' => $a->status,
            'notify_client' => $a->notify_client,
            'customer' => $a->customer ? ['id' => $a->customer->id, 'name' => $a->customer->name, 'phone' => $a->customer->phone] : null,
            'lead' => $a->lead ? ['id' => $a->lead->id, 'name' => $a->lead->name, 'phone' => $a->lead->phone] : null,
            'project' => $a->project ? ['id' => $a->project->id, 'name' => $a->project->name] : null,
            'crew' => $a->attendees->map(fn (User $u): array => ['id' => $u->id, 'name' => $u->name])->values(),
            'updates' => $a->updates->map(fn (AppointmentUpdate $u): array => self::presentUpdate($u))->values(),
            'can_update' => $a->editableBy($viewer),
        ];
    }

    /** @return array<string, mixed> */
    public static function presentUpdate(AppointmentUpdate $u): array
    {
        return [
            'id' => $u->id, 'kind' => $u->kind, 'eta_minutes' => $u->eta_minutes, 'note' => $u->note,
            'emailed' => $u->emailed, 'by' => $u->user?->name, 'text' => $u->sentence(), 'created_at' => $u->created_at->toISOString(),
        ];
    }
}
