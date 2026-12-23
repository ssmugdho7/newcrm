<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\AppointmentUpdate;
use App\Models\CrmNotification;
use App\Models\CustomerAccount;
use App\Models\Lead;
use App\Models\LeadStatus;
use App\Models\Project;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Appointments with customers and leads. Staff see the ones they booked or
 * attend; the appointments grant sees and edits all. Customers see published
 * appointments for their own account in the portal.
 */
class AppointmentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            // Every appointment of one customer, project or lead, or everyone's in a range of days.
            'customer' => ['sometimes', 'integer', 'min:1'],
            'project' => ['sometimes', 'integer', 'min:1'],
            'lead' => ['sometimes', 'integer', 'min:1'],
            'from' => ['required_without_all:customer,project,lead', 'date_format:Y-m-d'],
            'to' => ['required_with:from', 'date_format:Y-m-d', 'after_or_equal:from'],
            'mine' => ['sometimes', 'boolean'],
        ]);
        $user = $request->user();
        $query = Appointment::query()->visibleTo($user)->with('attendees:id,name', 'customer:id,name', 'lead:id,name', 'project:id,name');
        if (isset($input['from'])) {
            $from = CarbonImmutable::parse($input['from'])->startOfDay();
            $to = CarbonImmutable::parse($input['to'])->addDay()->startOfDay();
            abort_if($from->diffInDays($to) > 62, 422, 'Choose a range of up to 62 days.');
            $query->where('starts_at', '<', $to)->where('ends_at', '>', $from);
        }
        foreach (['project', 'lead'] as $about) {
            if (isset($input[$about])) {
                $query->where("{$about}_id", $input[$about]);
            }
        }
        if (isset($input['customer'])) {
            $query->where('customer_account_id', $input['customer']);
        }
        // A customer's list starts with the latest, the calendar with the first.
        $query->orderBy('starts_at', isset($input['from']) ? 'asc' : 'desc')->orderBy('id');
        if ($request->boolean('mine')) {
            $query->whereHas('attendees', fn ($attendee) => $attendee->whereKey($user->id));
        }

        return response()->json(['data' => $query->limit(500)->get()->map(fn (Appointment $a): array => $this->present($a, $user))]);
    }

    /** Choices for the booking form, limited to what the user may link. */
    public function options(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);

        return response()->json(['data' => [
            'projects' => Project::query()->forStaff($user)->whereNotIn('status', Project::CLOSED)->orderBy('name')->limit(300)->get(['id', 'name', 'customer_account_id']),
            'leads' => Lead::query()->visibleTo($user)->whereNotIn('status', LeadStatus::keysFor('won', 'lost'))->orderBy('name')->limit(300)->get(['id', 'name']),
            'customers' => Gate::forUser($user)->allows('pick-customers') ? CustomerAccount::query()->orderBy('name')->limit(500)->get(['id', 'name']) : [],
            'staff' => User::query()->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')->orderBy('name')->get(['id', 'name']),
        ]]);
    }

    public function show(Request $request, int $appointment): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = Appointment::query()->visibleTo($request->user())
            ->with(['attendees:id,name', 'customer:id,name', 'lead:id,name', 'project:id,name', 'creator:id,name',
                'updates' => fn ($updates) => $updates->with('user:id,name')->limit(20)])->findOrFail($appointment);

        return response()->json(['data' => $this->present($record, $request->user())]);
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $this->validated($request);
        $appointment = DB::transaction(function () use ($request, $input): Appointment {
            $appointment = new Appointment;
            $appointment->created_by = $request->user()->id;
            $this->fill($appointment, $input);
            $appointment->save();
            $appointment->attendees()->sync($input['attendee_ids']);

            return $appointment;
        });
        CrmNotification::send($input['attendee_ids'], $request->user(), 'appointment.invited',
            "{$request->user()->name} added you to {$appointment->title}", $this->when($appointment), "/admin/calendar?appointment={$appointment->id}");

        return response()->json(['data' => $this->present($appointment->load('attendees:id,name', 'customer:id,name', 'lead:id,name', 'project:id,name'), $request->user())], 201);
    }

    public function update(Request $request, int $appointment): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $this->validated($request, updating: true);
        [$record, $added, $moved, $before] = DB::transaction(function () use ($request, $appointment, $input): array {
            $record = Appointment::query()->visibleTo($request->user())->with('attendees:id')->lockForUpdate()->findOrFail($appointment);
            abort_unless($record->editableBy($request->user()), 403);
            $before = $record->attendees->pluck('id')->all();
            $oldStart = $record->starts_at;
            $oldStatus = $record->status;
            $this->fill($record, $input);
            $record->status = $input['status'];
            $record->save();
            $record->attendees()->sync($input['attendee_ids']);
            $added = array_values(array_diff($input['attendee_ids'], $before));
            $changed = ! $record->starts_at->equalTo($oldStart) || $record->status !== $oldStatus;

            return [$record, $added, $changed, array_values(array_intersect($before, $input['attendee_ids']))];
        });
        $link = "/admin/calendar?appointment={$record->id}";
        CrmNotification::send($added, $request->user(), 'appointment.invited', "{$request->user()->name} added you to {$record->title}", $this->when($record), $link);
        if ($moved) {
            $title = $record->status === 'cancelled' ? "{$record->title} was cancelled" : "{$record->title} was updated";
            CrmNotification::send($before, $request->user(), 'appointment.changed', $title, $this->when($record), $link);
        }

        return response()->json(['data' => $this->present($record->load('attendees:id,name', 'customer:id,name', 'lead:id,name', 'project:id,name'), $request->user())]);
    }

    public function destroy(Request $request, int $appointment): Response
    {
        abort_unless($request->user()->isStaff(), 403);
        DB::transaction(function () use ($request, $appointment): void {
            $record = Appointment::query()->visibleTo($request->user())->with('attendees:id')->lockForUpdate()->findOrFail($appointment);
            abort_unless($record->editableBy($request->user()), 403);
            $record->moveToTrash($request->user());
        });

        return response()->noContent();
    }

    public function portal(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->role === UserRole::Customer && $user->customer_account_id !== null, 403);
        $rows = Appointment::query()
            ->where('customer_account_id', $user->customer_account_id)->where('client_visible', true)
            ->where('ends_at', '>=', now()->subDays(30))
            ->with(['attendees:id,name', 'updates' => fn ($updates) => $updates->with('user:id,name')])->orderBy('starts_at')->limit(20)->get();

        return response()->json(['data' => $rows->map(fn (Appointment $a): array => [
            'id' => $a->id,
            'title' => $a->title,
            'starts_at' => $a->starts_at->toISOString(),
            'ends_at' => $a->ends_at->toISOString(),
            'location' => $a->location,
            'meeting_url' => $a->meeting_url,
            'status' => $a->status,
            'service_type' => $a->service_type,
            'staff' => $a->attendees->pluck('name')->values(),
            // The latest crew update, for today's visit: "on the way, about 20 minutes", "arrived" or "finished".
            'crew_update' => ($latest = $a->updates->first()) ? ['kind' => $latest->kind, 'eta_minutes' => $latest->eta_minutes,
                'text' => $latest->sentence(), 'created_at' => $latest->created_at->toISOString()] : null,
        ])]);
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, bool $updating = false): array
    {
        $input = $request->validate([
            'title' => ['required', 'string', 'max:150'],
            'starts_at' => ['required', 'date'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
            'location' => ['nullable', 'string', 'max:255'],
            'meeting_url' => ['nullable', 'string', 'max:500'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'customer_account_id' => ['nullable', 'integer', Rule::exists('customer_accounts', 'id')],
            'lead_id' => ['nullable', 'integer'],
            'project_id' => ['nullable', 'integer'],
            'client_visible' => ['sometimes', 'boolean'],
            'service_type' => ['nullable', 'string', 'max:100'],
            'notify_client' => ['sometimes', 'boolean'],
            'status' => [$updating ? 'required' : 'prohibited', Rule::in(Appointment::STATUSES)],
            'attendee_ids' => ['sometimes', 'array', 'list', 'max:50'],
            'attendee_ids.*' => ['bail', 'required', 'integer', 'distinct', Rule::exists('users', 'id')
                ->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')],
        ]);
        if (filled($input['meeting_url'] ?? null) && Appointment::meetingUrl($input['meeting_url']) === null) {
            throw ValidationException::withMessages(['meeting_url' => 'Paste the video call link, starting with https://.']);
        }
        $user = $request->user();
        $starts = CarbonImmutable::parse($input['starts_at']);
        if (CarbonImmutable::parse($input['ends_at'])->greaterThan($starts->addDays(14))) {
            throw ValidationException::withMessages(['ends_at' => 'An appointment can last up to 14 days.']);
        }
        if (! empty($input['lead_id']) && ! Lead::query()->visibleTo($user)->whereKey($input['lead_id'])->exists()) {
            throw ValidationException::withMessages(['lead_id' => 'Choose a lead you can see.']);
        }
        if (! empty($input['project_id'])) {
            $project = Project::query()->forStaff($user)->find($input['project_id']);
            if ($project === null) {
                throw ValidationException::withMessages(['project_id' => 'Choose a project you work on.']);
            }
            if (! empty($input['customer_account_id']) && (int) $input['customer_account_id'] !== $project->customer_account_id) {
                throw ValidationException::withMessages(['customer_account_id' => 'The project belongs to a different customer.']);
            }
            $input['customer_account_id'] = $project->customer_account_id;
        } elseif (! empty($input['customer_account_id']) && ! Gate::forUser($user)->allows('pick-customers')) {
            throw ValidationException::withMessages(['customer_account_id' => 'Choose the customer through one of your projects.']);
        }
        if (($input['client_visible'] ?? false) && empty($input['customer_account_id'])) {
            throw ValidationException::withMessages(['client_visible' => 'Choose a customer before sharing it in their portal.']);
        }
        if (($input['notify_client'] ?? false) && empty($input['customer_account_id'])) {
            throw ValidationException::withMessages(['notify_client' => 'Choose a customer before turning on crew emails.']);
        }
        $input['attendee_ids'] = array_values(array_map('intval', $input['attendee_ids'] ?? [])) ?: [$user->id];

        return $input;
    }

    /** @param  array<string, mixed>  $input */
    private function fill(Appointment $appointment, array $input): void
    {
        $appointment->forceFill([
            'title' => trim($input['title']),
            'starts_at' => CarbonImmutable::parse($input['starts_at']),
            'ends_at' => CarbonImmutable::parse($input['ends_at']),
            'location' => isset($input['location']) ? trim($input['location']) ?: null : null,
            'meeting_url' => Appointment::meetingUrl($input['meeting_url'] ?? null),
            'notes' => isset($input['notes']) ? trim($input['notes']) ?: null : null,
            'customer_account_id' => $input['customer_account_id'] ?? null,
            'lead_id' => $input['lead_id'] ?? null,
            'project_id' => $input['project_id'] ?? null,
            'client_visible' => (bool) ($input['client_visible'] ?? false),
            'service_type' => isset($input['service_type']) ? trim($input['service_type']) ?: null : null,
            'notify_client' => (bool) ($input['notify_client'] ?? false),
        ]);
    }

    private function when(Appointment $appointment): string
    {
        return $appointment->starts_at->setTimezone('America/New_York')->format('D, M j \a\t g:i A');
    }

    /** @return array<string, mixed> */
    private function present(Appointment $a, User $viewer): array
    {
        return [
            'id' => $a->id,
            'title' => $a->title,
            'starts_at' => $a->starts_at->toISOString(),
            'ends_at' => $a->ends_at->toISOString(),
            'location' => $a->location,
            'meeting_url' => $a->meeting_url,
            'notes' => $a->notes,
            'status' => $a->status,
            'client_visible' => $a->client_visible,
            'service_type' => $a->service_type,
            'notify_client' => $a->notify_client,
            'booked_online' => (bool) $a->booked_online,
            'contact' => $a->booked_online ? ['name' => $a->contact_name, 'email' => $a->contact_email, 'phone' => $a->contact_phone] : null,
            'updates' => $a->relationLoaded('updates') ? $a->updates->map(fn (AppointmentUpdate $u): array => CrewJobController::presentUpdate($u))->values() : [],
            'customer' => $a->customer ? ['id' => $a->customer->id, 'name' => $a->customer->name] : null,
            'lead' => $a->lead ? ['id' => $a->lead->id, 'name' => $a->lead->name] : null,
            'project' => $a->project ? ['id' => $a->project->id, 'name' => $a->project->name] : null,
            'attendees' => $a->attendees->map(fn (User $u): array => ['id' => $u->id, 'name' => $u->name])->values(),
            'created_by' => $a->created_by,
            'can_edit' => $a->editableBy($viewer),
        ];
    }
}
