<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Alarm;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Each staff member's own daily alarms (legacy task alarms). Owner only, administrators
 * included: an alarm is personal, like My to-dos.
 */
class AlarmController extends Controller
{
    public const MAX_PER_USER = 50;

    public function index(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $alarms = Alarm::query()->where('user_id', $user->id)->with('task:id,name')->orderBy('time')->orderBy('id')->get();

        return response()->json(['data' => $alarms->map(fn (Alarm $alarm): array => $this->present($alarm))]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        if (Alarm::query()->where('user_id', $user->id)->count() >= self::MAX_PER_USER) {
            throw ValidationException::withMessages(['title' => 'You have '.self::MAX_PER_USER.' alarms. Delete one first.']);
        }
        $alarm = new Alarm($this->validated($request, $user));
        $alarm->user_id = $user->id;
        $alarm->schedule();
        $alarm->save();

        return response()->json(['data' => $this->present($alarm->load('task:id,name'))], 201);
    }

    public function update(Request $request, int $alarm): JsonResponse
    {
        $user = $this->staff($request);
        $record = $this->own($user, $alarm);
        $record->fill($this->validated($request, $user));
        $record->schedule();
        $record->save();

        return response()->json(['data' => $this->present($record->load('task:id,name'))]);
    }

    public function destroy(Request $request, int $alarm): Response
    {
        $this->own($this->staff($request), $alarm)->delete();

        return response()->noContent();
    }

    public function dismiss(Request $request, int $alarm): JsonResponse
    {
        $record = $this->own($this->staff($request), $alarm);
        $record->forceFill(['dismissed_at' => now()])->save();

        return response()->json(['data' => $this->present($record->load('task:id,name'))]);
    }

    /** Rings again in 5 to 60 minutes; the regular schedule carries on after that. */
    public function snooze(Request $request, int $alarm): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate(['minutes' => ['required', 'integer', Rule::in([5, 10, 15, 30, 60])]]);
        $record = $this->own($user, $alarm);
        abort_unless($record->active, 409, 'Turn the alarm on before snoozing it.');
        $again = now()->addMinutes($input['minutes']);
        $record->forceFill([
            'dismissed_at' => now(),
            'next_fire_at' => $record->next_fire_at === null || $record->next_fire_at->greaterThan($again) ? $again : $record->next_fire_at,
        ])->save();

        return response()->json(['data' => $this->present($record->load('task:id,name'))]);
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, User $user): array
    {
        $input = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'note' => ['nullable', 'string', 'max:500'],
            'time' => ['required', 'string', 'regex:/^([01]\d|2[0-3]):[0-5]\d$/'],
            'days' => ['required', 'array', 'list', 'min:1', 'max:7'],
            'days.*' => ['integer', 'distinct', 'between:1,7'],
            'timezone' => ['required', 'string', 'timezone:all'],
            'sound' => ['required', Rule::in(Alarm::SOUNDS)],
            'email' => ['required', 'boolean'],
            'active' => ['required', 'boolean'],
            'task_id' => ['nullable', 'integer'],
        ], ['time.regex' => 'Use a time such as 09:30.']);
        if (filled($input['task_id'] ?? null) && ! TaskWorkController::visibleTasks($user)->whereKey($input['task_id'])->exists()) {
            throw ValidationException::withMessages(['task_id' => 'Choose a task you can see.']);
        }
        $days = array_map('intval', $input['days']);
        sort($days);

        return [
            'title' => trim($input['title']), 'note' => filled($input['note'] ?? null) ? trim($input['note']) : null,
            'time' => $input['time'], 'days' => $days, 'timezone' => $input['timezone'], 'sound' => $input['sound'],
            'email' => (bool) $input['email'], 'active' => (bool) $input['active'], 'task_id' => $input['task_id'] ?? null,
        ];
    }

    private function staff(Request $request): User
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);

        return $user;
    }

    private function own(User $user, int $id): Alarm
    {
        return Alarm::query()->where('user_id', $user->id)->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private function present(Alarm $alarm): array
    {
        return [
            'id' => $alarm->id,
            'title' => $alarm->title,
            'note' => $alarm->note,
            'time' => $alarm->time,
            'days' => array_map('intval', (array) $alarm->days),
            'timezone' => $alarm->timezone,
            'sound' => $alarm->sound,
            'email' => $alarm->email,
            'active' => $alarm->active,
            'task' => $alarm->task ? ['id' => $alarm->task->id, 'name' => $alarm->task->name] : null,
            'next_fire_at' => $alarm->next_fire_at?->toISOString(),
            'last_fired_at' => $alarm->last_fired_at?->toISOString(),
            'ringing' => $alarm->ringing(),
        ];
    }
}
