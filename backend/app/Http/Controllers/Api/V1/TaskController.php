<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\TaskComment;
use App\Models\TimeEntry;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TaskController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'project_id' => ['sometimes', 'integer', 'min:1'],
            'status' => ['nullable', Rule::in(Task::STATUSES)],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = $this->forStaff($request->user())->with('assignees:id,name', 'project:id,name');
        foreach (['project_id', 'status'] as $field) {
            if (isset($input[$field])) {
                $query->where($field, $input[$field]);
            }
        }

        return response()->json($query->latest('id')->paginate(24));
    }

    public function show(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        $record = $this->forStaff($request->user())->findOrFail($task);
        $viewer = $request->user();
        $time = $record->timeEntries()->with(['task:id,name', 'project:id,name', 'user:id,name'])->latest('started_at')->get();
        $timer = new TimeEntryController;

        return response()->json(['data' => $record->load('assignees:id,name', 'project:id,name')->toArray() + [
            'checklist' => $record->checklistItems()->with('completer:id,name')->get()->map(fn (TaskChecklistItem $item): array => TaskWorkController::presentItem($item)),
            'comments' => $record->comments()->with('author:id,name')->latest('id')->limit(200)->get()->reverse()->values()->map(fn (TaskComment $comment): array => TaskWorkController::presentComment($comment, $viewer)),
            'time' => [
                'total_minutes' => (int) $time->sum(fn (TimeEntry $entry): int => $timer->present($entry, $viewer)['minutes']),
                'entries' => $time->take(30)->map(fn (TimeEntry $entry): array => $timer->present($entry, $viewer) + ['user' => $entry->user?->name])->values(),
            ],
        ]]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateTask($request, creating: true);
        $task = DB::transaction(function () use ($request, $input): Task {
            $project = Project::query()->lockForUpdate()->findOrFail($input['project_id']);
            $this->validateAssignees($project, $input['assignee_ids'] ?? []);
            $task = $project->tasks()->create(Arr::except($input, ['project_id', 'assignee_ids']));
            $task->assignees()->sync($input['assignee_ids'] ?? []);
            ProjectActivity::record($project->id, $request->user(), 'task.created', "added task {$task->name}", $task->id);
            self::notifyAssigned($input['assignee_ids'] ?? [], $request->user(), $task, $project->name);

            return $task;
        });

        return $this->response($task, 201);
    }

    public function update(Request $request, int $task): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateTask($request, creating: false);
        $record = DB::transaction(function () use ($request, $task, $input): Task {
            $record = $this->forStaff($request->user())->findOrFail($task);
            $project = Project::query()->lockForUpdate()->findOrFail($record->project_id);
            $record = Task::query()->lockForUpdate()->findOrFail($task);
            $this->validateAssignees($project, $input['assignee_ids'] ?? []);
            $before = $record->status;
            $record->update(Arr::except($input, ['assignee_ids']));
            $changes = $record->assignees()->sync($input['assignee_ids'] ?? []);
            self::notifyAssigned($changes['attached'], $request->user(), $record, $project->name);
            ProjectActivity::record($record->project_id, $request->user(), 'task.updated', $before !== $record->status
                ? "moved {$record->name} from ".self::statusLabel($before).' to '.self::statusLabel($record->status)
                : "updated {$record->name}", $record->id);

            return $record;
        });

        return $this->response($record);
    }

    public function updateStatus(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(['status' => ['required', Rule::in(Task::STATUSES)]]);
        $record = DB::transaction(function () use ($request, $task, $input): Task {
            $record = $this->forStaff($request->user())->findOrFail($task);
            Project::query()->lockForUpdate()->findOrFail($record->project_id);
            $record = $this->forStaff($request->user())->lockForUpdate()->findOrFail($task);
            Gate::authorize('updateStatus', $record);
            $before = $record->status;
            $record->update($input);
            if ($before !== $record->status) {
                ProjectActivity::record($record->project_id, $request->user(), 'task.status', "moved {$record->name} from ".self::statusLabel($before).' to '.self::statusLabel($record->status), $record->id);
            }

            return $record;
        });

        return $this->response($record);
    }

    public function destroy(Request $request, int $task): Response
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(function () use ($request, $task): void {
            $record = $this->forStaff($request->user())->lockForUpdate()->findOrFail($task);
            $record->moveToTrash($request->user());
            ProjectActivity::record($record->project_id, $request->user(), 'task.trashed', "moved {$record->name} to Trash");
        });

        return response()->noContent();
    }

    /** @param  array<int>  $userIds */
    private static function notifyAssigned(array $userIds, User $actor, Task $task, string $projectName): void
    {
        CrmNotification::send($userIds, $actor, 'task.assigned', "{$actor->name} assigned you {$task->name}", $projectName, "/admin/tasks/{$task->id}");
    }

    private static function statusLabel(string $status): string
    {
        return ['not_started' => 'Not started', 'in_progress' => 'In progress', 'review' => 'Review', 'completed' => 'Completed'][$status] ?? $status;
    }

    private function forStaff(User $user): Builder
    {
        return Task::query()->whereHas('project', fn ($project) => $project->forStaff($user));
    }

    private function response(Task $task, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $task->load('assignees:id,name', 'project:id,name')], $status);
    }

    private function validateTask(Request $request, bool $creating): array
    {
        return $request->validate([
            'project_id' => $creating ? ['required', 'integer', 'min:1'] : ['prohibited'],
            'name' => ['required', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:5000'],
            'status' => ['required', Rule::in(Task::STATUSES)],
            'due_on' => ['nullable', 'date_format:Y-m-d'],
            'client_visible' => ['required', 'boolean'],
            'assignee_ids' => ['sometimes', 'array', 'list', 'max:50'],
            'assignee_ids.*' => ['integer', 'min:1', 'distinct'],
        ]);
    }

    private function validateAssignees(Project $project, array $ids): void
    {
        if ($ids !== [] && $project->members()->whereIn('users.id', $ids)->count() !== count($ids)) {
            throw ValidationException::withMessages(['assignee_ids' => 'Every task assignee must belong to the project team.']);
        }
    }
}
