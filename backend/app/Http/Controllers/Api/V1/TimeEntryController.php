<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\Task;
use App\Models\TimeEntry;
use App\Models\User;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

/**
 * Time tracking. Each person has at most one running timer; starting another
 * stops the first. Stopping books whole minutes, capped at a working day.
 */
class TimeEntryController extends Controller
{
    private const TIMESHEETS = 300;

    public function index(Request $request): JsonResponse
    {
        $viewer = $request->user();
        abort_unless($viewer->isStaff(), 403);
        $input = $request->validate([
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'user' => ['sometimes', 'integer', 'min:1'],
        ]);
        $from = CarbonImmutable::parse($input['from'])->startOfDay();
        $to = CarbonImmutable::parse($input['to'])->endOfDay();
        abort_if($from->diffInDays($to) > 62, 422, 'Choose a range of two months or less.');
        $userId = (int) ($input['user'] ?? $viewer->id);
        abort_unless($userId === $viewer->id || $viewer->hasPermission(Permissions::PROJECTS_MANAGE), 403);

        $entries = TimeEntry::query()->where('user_id', $userId)->whereBetween('started_at', [$from, $to])
            ->with(['task:id,name', 'project:id,name'])->orderByDesc('started_at')->limit(500)->get();

        return response()->json([
            'data' => $entries->map(fn (TimeEntry $entry): array => $this->present($entry, $viewer)),
            'meta' => ['total_minutes' => (int) $entries->sum(fn (TimeEntry $entry): int => $this->minutes($entry))],
        ]);
    }

    public function current(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $running = $this->running($request->user())?->load(['task:id,name', 'project:id,name']);

        return response()->json(['data' => $running ? $this->present($running, $request->user()) : null]);
    }

    public function start(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $user = $request->user();
        $record = TaskWorkController::visibleTasks($user)->findOrFail($task);
        $entry = DB::transaction(function () use ($user, $record): TimeEntry {
            User::query()->lockForUpdate()->findOrFail($user->id);
            $running = $this->running($user);
            if ($running?->task_id === $record->id) {
                return $running;
            }
            if ($running !== null) {
                $this->finish($running, $user);
            }
            $entry = new TimeEntry;
            $entry->forceFill(['task_id' => $record->id, 'project_id' => $record->project_id, 'user_id' => $user->id, 'started_at' => now()])->save();

            return $entry;
        }, 3);

        return response()->json(['data' => $this->present($entry->load(['task:id,name', 'project:id,name']), $user)], 201);
    }

    public function stop(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $input = $request->validate(['note' => ['nullable', 'string', 'max:300']]);
        $entry = DB::transaction(function () use ($user, $input): ?TimeEntry {
            User::query()->lockForUpdate()->findOrFail($user->id);
            $running = $this->running($user);
            if ($running !== null) {
                $running->note = filled($input['note'] ?? null) ? trim($input['note']) : $running->note;
                $this->finish($running, $user);
            }

            return $running;
        }, 3);
        abort_if($entry === null, 409, 'No timer is running.');

        return response()->json(['data' => $this->present($entry->load(['task:id,name', 'project:id,name']), $user)]);
    }

    public function store(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $user = $request->user();
        $record = TaskWorkController::visibleTasks($user)->findOrFail($task);
        $input = $request->validate([
            'minutes' => ['required', 'integer', 'between:1,'.TimeEntry::MAX_MINUTES],
            'worked_on' => ['required', 'date_format:Y-m-d', 'before_or_equal:today', 'after:2000-01-01'],
            'note' => ['nullable', 'string', 'max:300'],
        ]);
        $start = CarbonImmutable::parse($input['worked_on'])->setTime(9, 0);
        $entry = new TimeEntry;
        $entry->forceFill([
            'task_id' => $record->id, 'project_id' => $record->project_id, 'user_id' => $user->id,
            'started_at' => $start, 'ended_at' => $start->addMinutes($input['minutes']), 'minutes' => $input['minutes'],
            'note' => filled($input['note'] ?? null) ? trim($input['note']) : null,
        ])->save();
        ProjectActivity::record($record->project_id, $user, 'time.logged', 'logged '.self::duration($entry->minutes)." on {$record->name}", $record->id);

        return response()->json(['data' => $this->present($entry->load(['task:id,name', 'project:id,name']), $user)], 201);
    }

    public function destroy(Request $request, int $entry): Response
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $record = TimeEntry::findOrFail($entry);
        abort_unless($record->user_id === $user->id || $user->hasPermission(Permissions::PROJECTS_MANAGE), 403);
        $record->moveToTrash($user);

        return response()->noContent();
    }

    public function projectSummary(Request $request, int $project): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->isStaff(), 403);
        $record = Project::query()->forStaff($user)->findOrFail($project);
        $entries = TimeEntry::query()->where('project_id', $record->id)->with(['user:id,name', 'task:id,name'])->get();
        $people = $entries->groupBy('user_id')->map(fn ($rows): array => ['name' => $rows->first()->user?->name, 'minutes' => $rows->sum(fn (TimeEntry $entry): int => $this->minutes($entry))])
            ->sortByDesc('minutes')->values();
        $tasks = $entries->groupBy('task_id')->map(fn ($rows): array => ['id' => $rows->first()->task_id, 'name' => $rows->first()->task?->name, 'minutes' => $rows->sum(fn (TimeEntry $entry): int => $this->minutes($entry))])
            ->sortByDesc('minutes')->values();

        return response()->json(['data' => ['total_minutes' => $people->sum('minutes'), 'people' => $people, 'tasks' => $tasks->take(10),
            // The timesheets themselves, newest first.
            'entries' => $entries->sortByDesc('started_at')->take(self::TIMESHEETS)->values()->map(fn (TimeEntry $entry): array => $this->present($entry->setRelation('project', $record), $user) + ['user' => $entry->user?->name])]]);
    }

    /** @return array<string, mixed> */
    public function present(TimeEntry $entry, User $viewer): array
    {
        return [
            'id' => $entry->id,
            'task' => $entry->task ? ['id' => $entry->task->id, 'name' => $entry->task->name] : null,
            'project' => $entry->project ? ['id' => $entry->project->id, 'name' => $entry->project->name] : null,
            'user_id' => $entry->user_id,
            'started_at' => $entry->started_at->toISOString(),
            'ended_at' => $entry->ended_at?->toISOString(),
            'minutes' => $this->minutes($entry),
            'running' => $entry->isRunning(),
            'note' => $entry->note,
            'can_delete' => $entry->user_id === $viewer->id || $viewer->hasPermission(Permissions::PROJECTS_MANAGE),
        ];
    }

    public static function duration(int $minutes): string
    {
        $hours = intdiv($minutes, 60);

        return ($hours ? "{$hours}h " : '').($minutes % 60).'m';
    }

    private function minutes(TimeEntry $entry): int
    {
        return $entry->minutes ?? min(TimeEntry::MAX_MINUTES, (int) floor($entry->started_at->diffInSeconds(now()) / 60));
    }

    private function running(User $user): ?TimeEntry
    {
        return TimeEntry::query()->where('user_id', $user->id)->whereNull('ended_at')->latest('id')->first();
    }

    private function finish(TimeEntry $entry, User $user): void
    {
        $minutes = max(1, min(TimeEntry::MAX_MINUTES, (int) ceil($entry->started_at->diffInSeconds(now()) / 60)));
        $entry->forceFill(['ended_at' => $entry->started_at->addMinutes($minutes), 'minutes' => $minutes])->save();
        $task = Task::withTrashed()->find($entry->task_id);
        ProjectActivity::record($entry->project_id, $user, 'time.logged', 'logged '.self::duration($minutes).' on '.($task?->name ?? 'a task'), $entry->task_id);
    }
}
