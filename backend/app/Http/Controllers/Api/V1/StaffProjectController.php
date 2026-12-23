<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectStatus;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Models\User;
use App\Support\CustomFieldRecord;
use App\Support\Permissions;
use App\Support\ProjectList;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class StaffProjectController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(ProjectList::rules() + [
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', Rule::in([10, 24, 25, 50, 100, 500])],
        ]);
        $user = $request->user();
        $query = ProjectWorkspaceController::filtered($user, $input)->with(['customerAccount:id,name', 'members:id,name', 'projectStatus:id,name,phase,color'])->withProgress()
            ->withExists(['pins as pinned' => fn ($person) => $person->whereKey($user->id)]);
        ProjectList::sort($query, $input);
        $page = $query->paginate((int) ($input['per_page'] ?? 24));
        $rows = $page->getCollection();
        $fields = CustomFieldRecord::columns('project', $rows);
        $tags = RecordTag::namesFor('project', $rows->pluck('id')->all());
        $rows->each(fn (Project $row) => $this->dress($row, $user)->setAttribute('tag_names', $tags[$row->id] ?? []));

        return response()->json($page->toArray() + ['fields' => $fields]);
    }

    public function accounts(): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);

        return response()->json(['data' => CustomerAccount::query()->orderBy('name')->get(['id', 'name'])]);
    }

    public function show(Request $request, int $project): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        return $this->response($request, Project::query()->forStaff($request->user())->findOrFail($project));
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateProject($request, creating: true);
        $project = DB::transaction(function () use ($request, $input): Project {
            $project = new Project($this->values($input));
            $project->customer_account_id = $input['customer_account_id'];
            $project->created_by = $request->user()->id;
            // A new project has no permits yet, so one that needs them can't start out finished.
            $project->moveTo($this->chosenStatus($input), $input['status'] ?? 'planning');
            $project->save();
            $project->members()->sync($input['member_ids'] ?? []);
            ProjectWorkspaceController::notifyMembers($input['member_ids'] ?? [], $request->user(), $project);
            foreach (['agreement_id' => Agreement::class, 'sales_document_id' => SalesDocument::class] as $name => $model) {
                if (isset($input[$name])) {
                    // "Convert to project" on a contract, proposal or estimate: the two are linked from the start.
                    Gate::authorize(Permissions::SALES_MANAGE);
                    $from = $model::query()->lockForUpdate()->findOrFail($input[$name]);
                    if ($from->customer_account_id !== $project->customer_account_id) {
                        throw ValidationException::withMessages(['customer_account_id' => $name === 'agreement_id' ? 'Choose the customer this contract is with.' : 'Choose the customer this estimate is for.']);
                    }
                    $from->forceFill(['project_id' => $project->id])->save();
                }
            }

            return $project;
        });

        return $this->response($request, $project, 201);
    }

    public function update(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateProject($request, creating: false);
        $record = DB::transaction(function () use ($request, $project, $input): Project {
            $record = Project::query()->lockForUpdate()->findOrFail($project);
            // The form only offers active staff, so former employees already on the team stay on it (they can't sign in).
            $former = $record->members()->whereNotNull('users.disabled_at')->pluck('users.id')->all();
            $members = array_values(array_unique([...array_map(intval(...), $input['member_ids'] ?? []), ...$former]));
            // Finished work keeps its names; only open tasks need someone who is still on the team.
            if ($record->tasks()->where('status', '!=', 'completed')
                ->whereHas('assignees', fn ($query) => $query->whereNull('users.disabled_at')->whereNotIn('users.id', $members))
                ->exists()) {
                throw ValidationException::withMessages(['member_ids' => 'Reassign affected tasks before removing their staff from this project.']);
            }
            // The final inspection gate: the saved and the submitted "permit needed" both count, so
            // switching it off in the same save that finishes the project doesn't get around it.
            $before = $record->statusName();
            if (array_key_exists('project_status_id', $input) || isset($input['status'])) {
                $status = $this->chosenStatus($input) ?? (array_key_exists('project_status_id', $input) ? null : ($record->projectStatus?->phase === $input['status'] ? $record->projectStatus : null));
                $record->moveTo($status, $input['status'] ?? $record->status, (bool) ($input['permit_required'] ?? false));
            }
            $record->fill($this->values($input))->save();
            $after = $record->unsetRelation('projectStatus')->statusName();
            if ($before !== $after) {
                ProjectActivity::record($record->id, $request->user(), 'project.status', "moved the project from {$before} to {$after}");
            }
            $added = $record->members()->sync($members)['attached'];
            ProjectWorkspaceController::notifyMembers($added, $request->user(), $record);

            return $record;
        });

        return $this->response($request, $record);
    }

    public function destroy(Request $request, int $project): Response
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(function () use ($request, $project): void {
            Project::query()->lockForUpdate()->findOrFail($project)->moveToTrash($request->user());
        });

        return response()->noContent();
    }

    private function response(Request $request, Project $project, int $status = 200): JsonResponse
    {
        $record = Project::query()->with(['customerAccount:id,name', 'members:id,name', 'projectStatus:id,name,phase,color', 'creator:id,name'])->withProgress()->findOrFail($project->id);

        return response()->json(['data' => $this->dress($record, $request->user())], $status);
    }

    private function dress(Project $project, User $viewer): Project
    {
        $project->setAttribute('percent', $project->progressPercent());

        return Project::showsMoney($viewer) ? $project : $project->makeHidden(['cost_cents', 'rate_cents']);
    }

    /** @param  array<string, mixed>  $input */
    private function chosenStatus(array $input): ?ProjectStatus
    {
        return isset($input['project_status_id']) ? ProjectStatus::query()->findOrFail($input['project_status_id']) : null;
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    private function values(array $input): array
    {
        $values = Arr::except($input, ['member_ids', 'customer_account_id', 'agreement_id', 'sales_document_id', 'status', 'project_status_id']);

        return array_key_exists('summary', $values) ? ['summary' => $values['summary'] ?? ''] + $values : $values;
    }

    private function validateProject(Request $request, bool $creating): array
    {
        return $request->validate([
            'customer_account_id' => $creating ? ['required', 'integer', 'exists:customer_accounts,id'] : ['prohibited'],
            'agreement_id' => $creating ? ['sometimes', 'nullable', 'integer'] : ['prohibited'],
            'sales_document_id' => $creating ? ['sometimes', 'nullable', 'integer'] : ['prohibited'],
            'name' => ['required', 'string', 'max:180'],
            'summary' => ['present', 'nullable', 'string', 'max:60000'],
            // One of the company's statuses. A project that has none yet only has a phase.
            'project_status_id' => ['sometimes', 'nullable', 'integer', 'exists:project_statuses,id'],
            'status' => ['required_without:project_status_id', Rule::in(Project::STATUSES)],
            'client_visible' => ['required', 'boolean'],
            'permit_required' => ['sometimes', 'boolean'],
            'starts_on' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'deadline_on' => ['sometimes', 'nullable', 'date_format:Y-m-d', ...($request->filled('starts_on') ? ['after_or_equal:starts_on'] : [])],
            'billing_type' => ['sometimes', Rule::in(Project::BILLING_TYPES)],
            'cost_cents' => ['sometimes', 'nullable', 'integer', 'between:0,100000000000'],
            'rate_cents' => ['sometimes', 'nullable', 'integer', 'between:0,100000000'],
            'estimated_hours' => ['sometimes', 'nullable', 'numeric', 'decimal:0,2', 'between:0,100000'],
            // Empty means it follows the finished tasks.
            'progress' => ['sometimes', 'nullable', 'integer', 'between:0,100'],
            'scope_of_work' => ['sometimes', 'nullable', 'string', 'max:60000'],
            'member_ids' => ['sometimes', 'array', 'list', 'max:100'],
            'member_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')],
        ]);
    }
}
