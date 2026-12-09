<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectPermit;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Permits and inspections on a project (legacy sc_admin_fixes permit controls). Staff who can see
 * the project read them; project managers record and change them.
 */
class ProjectPermitController extends Controller
{
    public function index(Request $request, int $project): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);

        return response()->json($this->payload($record));
    }

    public function store(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $input = $this->validated($request);
        $permit = new ProjectPermit;
        $permit->forceFill(['project_id' => $record->id, 'created_by' => $request->user()->id]);
        $this->fill($permit, $input);
        $permit->save();
        ProjectActivity::record($record->id, $request->user(), 'permit.added', "Added permit {$permit->permit_type} (".ProjectPermit::STAGES[$permit->stage].')');

        return response()->json($this->payload($record), 201);
    }

    public function update(Request $request, int $project, int $permit): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $input = $this->validated($request, updating: true);
        DB::transaction(function () use ($request, $record, $permit, $input): void {
            $row = ProjectPermit::query()->where('project_id', $record->id)->lockForUpdate()->findOrFail($permit);
            if ($row->revision !== (int) $input['revision']) {
                throw ValidationException::withMessages(['revision' => 'Someone else changed this permit. Reload to see their changes.']);
            }
            $before = $row->stage;
            $this->fill($row, $input);
            $row->revision++;
            $row->save();
            if ($before !== $row->stage) {
                ProjectActivity::record($record->id, $request->user(), 'permit.stage', "Permit {$row->permit_type}: ".ProjectPermit::STAGES[$row->stage]);
            }
        });

        return response()->json($this->payload($record));
    }

    public function destroy(Request $request, int $project, int $permit): Response
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $record = Project::query()->forStaff($request->user())->findOrFail($project);
        $row = ProjectPermit::query()->where('project_id', $record->id)->findOrFail($permit);
        $row->delete();
        ProjectActivity::record($record->id, $request->user(), 'permit.removed', "Removed permit {$row->permit_type}");

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function validated(Request $request, bool $updating = false): array
    {
        return $request->validate([
            'permit_type' => ['required', 'string', 'max:100'],
            'permit_number' => ['nullable', 'string', 'max:100'],
            'jurisdiction' => ['nullable', 'string', 'max:191'],
            'stage' => ['required', Rule::in(array_keys(ProjectPermit::STAGES))],
            'applied_on' => ['nullable', 'date_format:Y-m-d'],
            'issued_on' => ['nullable', 'date_format:Y-m-d'],
            'expires_on' => ['nullable', 'date_format:Y-m-d'],
            'final_passed_on' => ['nullable', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'revision' => [$updating ? 'required' : 'prohibited', 'integer'],
        ]);
    }

    /** @param  array<string, mixed>  $input */
    private function fill(ProjectPermit $permit, array $input): void
    {
        $text = fn (string $key): ?string => isset($input[$key]) ? trim((string) $input[$key]) ?: null : null;
        $passed = $input['stage'] === 'final_passed';
        $permit->forceFill([
            'permit_type' => trim($input['permit_type']),
            'permit_number' => $text('permit_number'),
            'jurisdiction' => $text('jurisdiction'),
            'stage' => $input['stage'],
            'applied_on' => $input['applied_on'] ?? null,
            'issued_on' => $input['issued_on'] ?? null,
            'expires_on' => $input['expires_on'] ?? null,
            // The pass date is kept only on a passed permit, and defaults to today.
            'final_passed_on' => $passed ? ($input['final_passed_on'] ?? $permit->final_passed_on?->toDateString() ?? CarbonImmutable::now('America/New_York')->toDateString()) : null,
            'notes' => $text('notes'),
        ]);
    }

    /** @return array<string, mixed> */
    private function payload(Project $project): array
    {
        $permits = ProjectPermit::query()->where('project_id', $project->id)->orderBy('id')->get();

        return [
            'data' => $permits->map(fn (ProjectPermit $p): array => [
                'id' => $p->id, 'permit_type' => $p->permit_type, 'permit_number' => $p->permit_number, 'jurisdiction' => $p->jurisdiction,
                'stage' => $p->stage, 'stage_label' => ProjectPermit::STAGES[$p->stage] ?? $p->stage,
                'applied_on' => $p->applied_on?->toDateString(), 'issued_on' => $p->issued_on?->toDateString(),
                'expires_on' => $p->expires_on?->toDateString(), 'final_passed_on' => $p->final_passed_on?->toDateString(),
                'notes' => $p->notes, 'revision' => $p->revision,
            ])->values(),
            'meta' => [
                'permit_required' => $project->permit_required,
                'can_finish' => ! $project->permit_required || ProjectPermit::allowFinish($project),
                'stages' => ProjectPermit::STAGES,
            ],
        ];
    }
}
