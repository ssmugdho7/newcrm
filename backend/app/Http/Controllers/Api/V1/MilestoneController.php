<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectMilestone;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class MilestoneController extends Controller
{
    public function index(Request $request, int $project): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $request->validate(['milestone_page' => ['sometimes', 'integer', 'min:1']]);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);

        return response()->json($this->milestones($record)->orderBy('due_on')->orderBy('id')
            ->paginate(15, ['*'], 'milestone_page'));
    }

    public function portalIndex(Request $request, int $project): JsonResponse
    {
        Gate::authorize('viewAny', Project::class);
        $request->validate(['milestone_page' => ['sometimes', 'integer', 'min:1']]);
        $record = Project::query()->forCustomer($request->user())->findOrFail($project);

        return response()->json($this->milestones($record)->where('client_visible', true)->orderBy('due_on')->orderBy('id')
            ->paginate(15, ['id', 'name', 'due_on', 'status'], 'milestone_page'));
    }

    public function store(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateMilestone($request);
        $record = DB::transaction(function () use ($request, $project, $input): ProjectMilestone {
            $parent = Project::query()->lockForUpdate()->findOrFail($project);
            $record = new ProjectMilestone($input);
            $record->project_id = $parent->id;
            $record->save();
            ProjectActivity::record($parent->id, $request->user(), 'milestone.created', "added milestone {$record->name}");

            return $record;
        });

        return response()->json(['data' => $record], 201);
    }

    public function update(Request $request, int $project, int $milestone): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateMilestone($request);
        $record = DB::transaction(function () use ($request, $project, $milestone, $input): ProjectMilestone {
            $parent = Project::query()->lockForUpdate()->findOrFail($project);
            $record = $this->milestones($parent)->lockForUpdate()->findOrFail($milestone);
            $before = $record->status;
            $record->update($input);
            ProjectActivity::record($parent->id, $request->user(), 'milestone.updated', $before !== $record->status
                ? "marked milestone {$record->name} as ".str_replace('_', ' ', $record->status)
                : "updated milestone {$record->name}");

            return $record;
        });

        return response()->json(['data' => $record]);
    }

    public function destroy(Request $request, int $project, int $milestone): Response
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(function () use ($request, $project, $milestone): void {
            $parent = Project::query()->lockForUpdate()->findOrFail($project);
            $this->milestones($parent)->lockForUpdate()->findOrFail($milestone)->moveToTrash($request->user());
        });

        return response()->noContent();
    }

    private function milestones(Project $project): Builder
    {
        return ProjectMilestone::query()->where('project_id', $project->id);
    }

    private function validateMilestone(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'description' => ['sometimes', 'nullable', 'string', 'max:3000'],
            'starts_on' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'due_on' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['required', Rule::in(ProjectMilestone::STATUSES)],
            'client_visible' => ['required', 'boolean'],
        ]);
    }
}
