<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectVendor;
use App\Models\Vendor;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Subcontractors and suppliers on a project. Reading needs purchasing.view and writing
 * purchasing.manage, and in both cases the project must be one the staff member can see.
 */
class ProjectVendorController extends Controller
{
    public function index(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $record = $this->project($request, $project);

        return response()->json(['data' => ProjectVendor::query()->where('project_id', $record->id)->with('vendor:id,name,type,trade,phone,email,active')
            ->orderBy('id')->get()->map(fn (ProjectVendor $link) => $this->present($link))->all()]);
    }

    /** Adds one or several companies. Each keeps its usual trade unless one is typed for all of them. */
    public function store(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $record = $this->project($request, $project);
        $active = Rule::exists('vendors', 'id')->where('active', true)->whereNull('deleted_at');
        $input = $request->validate([
            'vendor_id' => ['required_without:vendor_ids', 'integer', $active],
            'vendor_ids' => ['sometimes', 'array', 'list', 'min:1', 'max:50'],
            'vendor_ids.*' => ['bail', 'required', 'integer', 'distinct', $active],
            'trade' => ['nullable', 'string', 'max:80'],
            'scope' => ['nullable', 'string', 'max:5000'],
        ], ['vendor_id.exists' => 'Pick an active subcontractor or supplier.', 'vendor_ids.*.exists' => 'Pick an active subcontractor or supplier.']);
        $chosen = $input['vendor_ids'] ?? [$input['vendor_id']];
        if (ProjectVendor::query()->where('project_id', $record->id)->whereIn('vendor_id', $chosen)->exists()) {
            throw ValidationException::withMessages([isset($input['vendor_ids']) ? 'vendor_ids' : 'vendor_id' => 'They are already on this project. Edit their scope instead.']);
        }
        $links = DB::transaction(fn () => Vendor::query()->whereIn('id', $chosen)->orderBy('name')->get()->map(function (Vendor $vendor) use ($record, $request, $input): ProjectVendor {
            $link = new ProjectVendor;
            $link->forceFill([
                'project_id' => $record->id, 'vendor_id' => $vendor->id, 'trade' => $this->text($input['trade'] ?? null) ?? $vendor->trade,
                'scope' => $this->text($input['scope'] ?? null), 'created_by' => $request->user()->id,
            ])->save();
            ProjectActivity::record($record->id, $request->user(), 'vendor.added', "added {$vendor->name} to the project");

            return $link->load('vendor');
        }));

        return response()->json(['data' => $this->present($links->first()), 'meta' => ['added' => $links->count()]], 201);
    }

    public function update(Request $request, int $project, int $link): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $record = $this->project($request, $project);
        $input = $request->validate(['trade' => ['nullable', 'string', 'max:80'], 'scope' => ['nullable', 'string', 'max:5000']]);
        $row = ProjectVendor::query()->where('project_id', $record->id)->findOrFail($link);
        $row->forceFill(['trade' => $this->text($input['trade'] ?? null), 'scope' => $this->text($input['scope'] ?? null)])->save();

        return response()->json(['data' => $this->present($row->load('vendor'))]);
    }

    public function destroy(Request $request, int $project, int $link): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $record = $this->project($request, $project);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $row = ProjectVendor::query()->where('project_id', $record->id)->with('vendor:id,name')->findOrFail($link);
        $row->delete();
        ProjectActivity::record($record->id, $request->user(), 'vendor.removed', 'removed '.($row->vendor?->name ?? 'a vendor').' from the project');

        return response()->noContent();
    }

    private function project(Request $request, int $project): Project
    {
        return Project::query()->forStaff($request->user())->findOrFail($project);
    }

    private function text(?string $value): ?string
    {
        $value = trim((string) $value);

        return $value === '' ? null : $value;
    }

    /** @return array<string, mixed> */
    private function present(ProjectVendor $link): array
    {
        return [
            'id' => $link->id, 'trade' => $link->trade, 'scope' => $link->scope,
            'vendor' => $link->vendor ? ['id' => $link->vendor->id, 'name' => $link->vendor->name, 'type' => $link->vendor->type,
                'phone' => $link->vendor->phone, 'email' => $link->vendor->email, 'active' => (bool) $link->vendor->active] : null,
        ];
    }
}
