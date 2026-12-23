<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\ProjectPermit;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Support\Permissions;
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
        $input = $request->validate(['q' => ['nullable', 'string', 'max:120'], 'tag' => ['nullable', 'string', 'max:40'], 'customer' => ['nullable', 'integer', 'min:1'], 'page' => ['sometimes', 'integer', 'min:1']]);
        $query = Project::query()->forStaff($request->user())->with('customerAccount:id,name')->withCount('tasks');
        if (($input['q'] ?? '') !== '') {
            $query->whereLike('name', '%'.$input['q'].'%');
        }
        if (isset($input['customer'])) {
            $query->where('customer_account_id', $input['customer']);
        }
        RecordTag::filter($query, $request->user(), $input['tag'] ?? null, 'project');

        return response()->json($query->latest('id')->paginate(24));
    }

    public function accounts(): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);

        return response()->json(['data' => CustomerAccount::query()->orderBy('name')->get(['id', 'name'])]);
    }

    public function show(Request $request, int $project): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        return $this->response(Project::query()->forStaff($request->user())->findOrFail($project));
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateProject($request, creating: true);
        if ($input['status'] === 'completed' && ($input['permit_required'] ?? false)) {
            // A new project has no permits yet, so it can't start out finished.
            throw ValidationException::withMessages(['status' => ProjectPermit::FINISH_BLOCKED]);
        }
        $project = DB::transaction(function () use ($input): Project {
            $project = new Project(Arr::except($input, ['member_ids', 'customer_account_id', 'agreement_id', 'sales_document_id']));
            $project->customer_account_id = $input['customer_account_id'];
            $project->save();
            $project->members()->sync($input['member_ids'] ?? []);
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

        return $this->response($project, 201);
    }

    public function update(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $this->validateProject($request, creating: false);
        $record = DB::transaction(function () use ($project, $input): Project {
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
            $required = $record->permit_required || ($input['permit_required'] ?? false);
            if ($input['status'] === 'completed' && $record->status !== 'completed' && $required && ! ProjectPermit::allowFinish($record)) {
                throw ValidationException::withMessages(['status' => ProjectPermit::FINISH_BLOCKED]);
            }
            $record->update(Arr::except($input, ['member_ids']));
            $record->members()->sync($members);

            return $record;
        });

        return $this->response($record);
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

    private function response(Project $project, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $project->load('customerAccount:id,name', 'members:id,name')->loadCount('tasks')], $status);
    }

    private function validateProject(Request $request, bool $creating): array
    {
        return $request->validate([
            'customer_account_id' => $creating ? ['required', 'integer', 'exists:customer_accounts,id'] : ['prohibited'],
            'agreement_id' => $creating ? ['sometimes', 'nullable', 'integer'] : ['prohibited'],
            'sales_document_id' => $creating ? ['sometimes', 'nullable', 'integer'] : ['prohibited'],
            'name' => ['required', 'string', 'max:180'],
            'summary' => ['required', 'string', 'max:5000'],
            'status' => ['required', Rule::in(Project::STATUSES)],
            'client_visible' => ['required', 'boolean'],
            'permit_required' => ['sometimes', 'boolean'],
            'starts_on' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'scope_of_work' => ['sometimes', 'nullable', 'string', 'max:60000'],
            'member_ids' => ['sometimes', 'array', 'list', 'max:100'],
            'member_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at')],
        ]);
    }
}
