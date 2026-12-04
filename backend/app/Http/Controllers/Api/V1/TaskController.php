<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\Task;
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

        return $this->response($this->forStaff($request->user())->findOrFail($task));
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateTask($request, creating: true);
        $task = DB::transaction(function () use ($input): Task {
            $project = Project::query()->lockForUpdate()->findOrFail($input['project_id']);
            $this->validateAssignees($project, $input['assignee_ids'] ?? []);
            $task = $project->tasks()->create(Arr::except($input, ['project_id', 'assignee_ids']));
            $task->assignees()->sync($input['assignee_ids'] ?? []);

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
            $record->update(Arr::except($input, ['assignee_ids']));
            $record->assignees()->sync($input['assignee_ids'] ?? []);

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
            $record->update($input);

            return $record;
        });

        return $this->response($record);
    }

    public function destroy(Request $request, int $task): Response
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(function () use ($request, $task): void {
            $this->forStaff($request->user())->lockForUpdate()->findOrFail($task)->moveToTrash($request->user());
        });

        return response()->noContent();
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
