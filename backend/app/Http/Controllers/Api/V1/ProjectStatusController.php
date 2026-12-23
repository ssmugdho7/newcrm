<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** The company's own project statuses. Every staff member reads them; administrators edit them. */
class ProjectStatusController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        return response()->json(['data' => ProjectStatus::query()->orderBy('position')->orderBy('id')->get(['id', 'name', 'phase', 'color', 'position'])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $status = ProjectStatus::create($request->validate($this->rules()) + ['position' => (int) ProjectStatus::max('position') + 1]);

        return response()->json(['data' => $status], 201);
    }

    public function update(Request $request, int $status): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = ProjectStatus::query()->findOrFail($status);
        $input = $request->validate($this->rules($record));
        // Changing what a status stands for would finish or reopen its projects behind everybody's back.
        abort_if(isset($input['phase']) && $input['phase'] !== $record->phase && Project::withTrashed()->where('project_status_id', $record->id)->exists(), 409,
            'Projects use this status, so what it stands for can’t change. Add another status instead.');
        $record->update($input);

        return response()->json(['data' => $record]);
    }

    /** The statuses in the order they were dragged into. */
    public function order(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $ids = $request->validate(['ids' => ['required', 'array', 'list', 'max:100'], 'ids.*' => ['integer', 'distinct', 'exists:project_statuses,id']])['ids'];
        DB::transaction(function () use ($ids): void {
            foreach ($ids as $position => $id) {
                ProjectStatus::query()->whereKey($id)->update(['position' => $position + 1]);
            }
        });

        return $this->index($request);
    }

    public function destroy(int $status): Response
    {
        Gate::authorize('manage-crm');
        $record = ProjectStatus::query()->findOrFail($status);
        abort_if(Project::withTrashed()->where('project_status_id', $record->id)->exists(), 409, 'Move the projects in this status first. Projects in Trash count too.');
        $record->delete();

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function rules(?ProjectStatus $record = null): array
    {
        $sometimes = $record === null ? [] : ['sometimes'];

        return [
            'name' => [...$sometimes, 'required', 'string', 'max:80', Rule::unique('project_statuses', 'name')->ignore($record?->id)],
            'phase' => [...$sometimes, 'required', Rule::in(Project::STATUSES)],
            'color' => [...$sometimes, 'required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
        ];
    }
}
