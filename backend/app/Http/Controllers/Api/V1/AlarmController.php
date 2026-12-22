<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Alarm;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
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
        $record->fill($this->validated($request, $user, $record));
        $record->schedule();
        $record->save();

        return response()->json(['data' => $this->present($record->load('task:id,name'))]);
    }

    public function destroy(Request $request, int $alarm): Response
    {
        $record = $this->own($this->staff($request), $alarm);
        $record->delete();
        if ($record->audio_path !== null) {
            Storage::disk('local')->delete($record->audio_path);
        }

        return response()->noContent();
    }

    /** Your own sound for the alarm (MP3, WAV, M4A or OGG, up to 3 MB). It becomes the alarm's sound. */
    public function uploadAudio(Request $request, int $alarm): JsonResponse
    {
        $record = $this->own($this->staff($request), $alarm);
        $input = $request->validate(['audio' => ['required', 'file', 'max:3072', 'mimes:'.implode(',', array_keys(Alarm::AUDIO_TYPES))]],
            ['audio.mimes' => 'Choose an MP3, WAV, M4A or OGG sound.', 'audio.max' => 'Choose a sound of 3 MB or less.']);
        $file = $input['audio'];
        $extension = strtolower($file->getClientOriginalExtension());
        $extension = array_key_exists($extension, Alarm::AUDIO_TYPES) ? $extension : 'mp3';
        $path = $file->storeAs('alarm-sounds', $record->id.'-'.Str::random(16).'.'.$extension, 'local');
        $old = $record->audio_path;
        $record->forceFill(['audio_path' => $path, 'audio_name' => Str::limit($file->getClientOriginalName(), 120, ''), 'sound' => 'custom'])->save();
        if ($old !== null && $old !== $path) {
            Storage::disk('local')->delete($old);
        }

        return response()->json(['data' => $this->present($record->load('task:id,name'))]);
    }

    /** Takes your own sound off. An alarm that was playing it goes back to a built-in sound. */
    public function destroyAudio(Request $request, int $alarm): Response
    {
        $record = $this->own($this->staff($request), $alarm);
        $path = $record->audio_path;
        abort_if($path === null, 404);
        $record->forceFill([
            'audio_path' => null, 'audio_name' => null,
            'sound' => $record->sound === 'custom' ? Alarm::DEFAULT_SOUND : $record->sound,
        ])->save();
        Storage::disk('local')->delete($path);

        return response()->noContent();
    }

    public function audio(Request $request, int $alarm): Response
    {
        $record = $this->own($this->staff($request), $alarm);
        abort_unless($record->audio_path !== null && Storage::disk('local')->exists($record->audio_path), 404);
        $type = Alarm::AUDIO_TYPES[pathinfo($record->audio_path, PATHINFO_EXTENSION)] ?? 'audio/mpeg';

        return response(Storage::disk('local')->get($record->audio_path), 200, [
            'Content-Type' => $type, 'Content-Disposition' => 'inline; filename="alarm-'.$record->id.'"', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff',
        ]);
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
    private function validated(Request $request, User $user, ?Alarm $existing = null): array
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
        if ($input['sound'] === 'custom' && ($existing === null || $existing->audio_path === null)) {
            throw ValidationException::withMessages(['sound' => 'Upload your own sound first (edit the alarm after adding it).']);
        }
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
            'audio_name' => $alarm->audio_path !== null ? $alarm->audio_name : null,
            'email' => $alarm->email,
            'active' => $alarm->active,
            'task' => $alarm->task ? ['id' => $alarm->task->id, 'name' => $alarm->task->name] : null,
            'next_fire_at' => $alarm->next_fire_at?->toISOString(),
            'last_fired_at' => $alarm->last_fired_at?->toISOString(),
            'ringing' => $alarm->ringing(),
        ];
    }
}
