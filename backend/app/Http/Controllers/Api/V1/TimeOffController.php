<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\TimeOffRequest;
use App\Models\User;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** Time off requests (legacy smartchoice_time_off): staff ask, approvers decide, recipients are told. */
class TimeOffController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate(['view' => ['sometimes', Rule::in(['mine', 'review', 'upcoming', 'past'])]]);
        $view = $input['view'] ?? 'mine';
        $query = TimeOffRequest::query()->visibleTo($user)->with(['user:id,name', 'reviewer:id,name', 'recipients:id,name']);
        match ($view) {
            'mine' => $query->where('user_id', $user->id)->latest('starts_at'),
            'review' => $query->where('status', 'pending')->orderBy('starts_at'),
            'upcoming' => $query->where('status', 'approved')->where('ends_at', '>=', now())->orderBy('starts_at'),
            'past' => $query->where('ends_at', '<', now())->latest('starts_at'),
        };

        return response()->json([
            'data' => $query->limit(100)->get()->map(fn (TimeOffRequest $item) => $this->present($item, $user)),
            'meta' => ['can_approve' => $user->hasPermission(Permissions::TIME_OFF_APPROVE), 'types' => TimeOffRequest::TYPES],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'leave_type' => ['required', Rule::in(array_keys(TimeOffRequest::TYPES))],
            'subject' => ['required', 'string', 'max:190'],
            'starts_at' => ['required', 'date'],
            'ends_at' => ['required', 'date', 'after:starts_at'],
            'reason' => ['nullable', 'string', 'max:5000'],
            'recipient_ids' => ['sometimes', 'array', 'list', 'max:10'],
            'recipient_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')],
        ]);
        $starts = CarbonImmutable::parse($input['starts_at'])->utc();
        $ends = CarbonImmutable::parse($input['ends_at'])->utc();
        if ($starts->diffInDays($ends) > 366) {
            throw ValidationException::withMessages(['ends_at' => 'A request can cover at most a year.']);
        }
        $item = DB::transaction(function () use ($user, $input, $starts, $ends): TimeOffRequest {
            $item = new TimeOffRequest(['leave_type' => $input['leave_type'], 'subject' => $input['subject'], 'starts_at' => $starts, 'ends_at' => $ends, 'reason' => $input['reason'] ?? null]);
            $item->forceFill(['user_id' => $user->id, 'status' => 'pending'])->save();
            $recipients = array_values(array_diff($input['recipient_ids'] ?? [], [$user->id]));
            $item->recipients()->sync($recipients);
            CrmNotification::send([...$this->approverIds(), ...$recipients], $user, 'time_off.requested',
                "{$user->name} asked for time off", $this->when($item), '/admin/time-off');

            return $item;
        });

        return response()->json(['data' => $this->present($item->load(['user:id,name', 'recipients:id,name']), $user)], 201);
    }

    public function decide(Request $request, int $timeOff): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate(['action' => ['required', Rule::in(['approve', 'decline'])], 'note' => ['nullable', 'string', 'max:2000']]);
        $item = DB::transaction(function () use ($user, $input, $timeOff): TimeOffRequest {
            $item = TimeOffRequest::query()->visibleTo($user)->lockForUpdate()->findOrFail($timeOff);
            abort_unless($user->hasPermission(Permissions::TIME_OFF_APPROVE), 403);
            if (! $item->canBeDecidedBy($user)) {
                throw ValidationException::withMessages(['action' => $item->status !== 'pending'
                    ? 'This request was already '.$item->status.'.' : 'Someone else has to decide your own request.']);
            }
            if ($input['action'] === 'decline' && blank($input['note'] ?? null)) {
                throw ValidationException::withMessages(['note' => 'Say why the request is declined.']);
            }
            $item->forceFill(['status' => $input['action'] === 'approve' ? 'approved' : 'declined', 'reviewed_by' => $user->id,
                'reviewed_at' => now(), 'review_note' => $input['note'] ?? null])->save();
            CrmNotification::send([$item->user_id, ...$item->recipients()->pluck('users.id')->all()], $user, 'time_off.'.$item->status,
                "Time off {$item->status}: {$item->subject}", $this->when($item), '/admin/time-off');

            return $item;
        });

        return response()->json(['data' => $this->present($item->load(['user:id,name', 'reviewer:id,name', 'recipients:id,name']), $user)]);
    }

    public function cancel(Request $request, int $timeOff): JsonResponse
    {
        $user = $this->staff($request);
        $item = DB::transaction(function () use ($user, $timeOff): TimeOffRequest {
            $item = TimeOffRequest::query()->where('user_id', $user->id)->lockForUpdate()->findOrFail($timeOff);
            if (! $item->canBeCancelledBy($user)) {
                throw ValidationException::withMessages(['status' => 'Only a pending request, or an approved one that hasn\'t started, can be cancelled.']);
            }
            $wasApproved = $item->status === 'approved';
            $item->forceFill(['status' => 'cancelled'])->save();
            CrmNotification::send([...($wasApproved ? $this->approverIds() : []), ...$item->recipients()->pluck('users.id')->all()], $user, 'time_off.cancelled',
                "{$user->name} cancelled time off", $this->when($item), '/admin/time-off');

            return $item;
        });

        return response()->json(['data' => $this->present($item->load(['user:id,name', 'reviewer:id,name', 'recipients:id,name']), $user)]);
    }

    private function staff(Request $request): User
    {
        abort_unless($request->user()->isStaff(), 403);

        return $request->user();
    }

    /** @return list<int> */
    private function approverIds(): array
    {
        return User::query()->whereIn('role', [UserRole::Admin, UserRole::Staff])->whereNull('disabled_at')->get()
            ->filter(fn (User $user): bool => $user->hasPermission(Permissions::TIME_OFF_APPROVE))->pluck('id')->values()->all();
    }

    private function when(TimeOffRequest $item): string
    {
        $zone = 'America/New_York';

        return $item->starts_at->setTimezone($zone)->format('D, M j g:i A').' to '.$item->ends_at->setTimezone($zone)->format('D, M j g:i A');
    }

    private function present(TimeOffRequest $item, User $viewer): array
    {
        return [
            'id' => $item->id, 'leave_type' => $item->leave_type, 'subject' => $item->subject,
            'starts_at' => $item->starts_at->toISOString(), 'ends_at' => $item->ends_at->toISOString(),
            'reason' => $item->reason, 'status' => $item->status,
            'user' => ['id' => $item->user->id, 'name' => $item->user->name],
            'reviewer' => $item->reviewer ? ['id' => $item->reviewer->id, 'name' => $item->reviewer->name] : null,
            'reviewed_at' => $item->reviewed_at?->toISOString(), 'review_note' => $item->review_note,
            'recipients' => $item->recipients->map(fn (User $user) => ['id' => $user->id, 'name' => $user->name])->values(),
            'can_decide' => $item->canBeDecidedBy($viewer), 'can_cancel' => $item->canBeCancelledBy($viewer),
        ];
    }
}
