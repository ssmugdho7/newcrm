<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\SupportDepartment;
use App\Models\SupportTicket;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Support departments. Customers see the names of departments that aren't hidden, to pick one on a new ticket.
 * Staff see every department with its members; administrators manage them.
 */
class SupportDepartmentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $user->isStaff()) {
            Gate::authorize('create', SupportTicket::class);

            return response()->json(['data' => SupportDepartment::query()->where('hidden_from_customers', false)->orderBy('name')->get(['id', 'name'])
                ->map(fn (SupportDepartment $department) => ['id' => $department->id, 'name' => $department->name])->all()]);
        }

        return response()->json(['data' => SupportDepartment::query()->with('members:id,name')->withCount('tickets')->orderBy('name')->get()
            ->map(fn (SupportDepartment $department) => $this->present($department))->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $department = DB::transaction(function () use ($request): SupportDepartment {
            $input = $this->input($request);
            $department = SupportDepartment::query()->create($input['fields']);
            $department->members()->sync($input['members']);

            return $department;
        });

        return response()->json(['data' => $this->present($department->load('members:id,name')->loadCount('tickets'))], 201);
    }

    public function update(Request $request, SupportDepartment $department): JsonResponse
    {
        Gate::authorize('manage-crm');
        DB::transaction(function () use ($request, $department): void {
            $input = $this->input($request, $department);
            $department->update($input['fields']);
            $department->members()->sync($input['members']);
        });

        return response()->json(['data' => $this->present($department->load('members:id,name')->loadCount('tickets'))]);
    }

    /** Its tickets stay, with no department. */
    public function destroy(Request $request, SupportDepartment $department): Response
    {
        Gate::authorize('manage-crm');
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $department->delete();

        return response()->noContent();
    }

    /** @return array{fields: array<string, mixed>, members: list<int>} */
    private function input(Request $request, ?SupportDepartment $department = null): array
    {
        $input = $request->validate([
            'name' => ['required', 'string', 'max:80', Rule::unique('support_departments', 'name')->ignore($department?->id)],
            'email' => ['nullable', 'email', 'max:254'],
            'hidden_from_customers' => ['sometimes', 'boolean'],
            'member_ids' => ['sometimes', 'list', 'max:200'],
            'member_ids.*' => ['integer', 'distinct', Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])],
        ]);

        return [
            'fields' => ['name' => trim($input['name']), 'email' => $input['email'] ?? null, 'hidden_from_customers' => (bool) ($input['hidden_from_customers'] ?? false)],
            'members' => array_map('intval', $input['member_ids'] ?? []),
        ];
    }

    /** @return array<string, mixed> */
    private function present(SupportDepartment $department): array
    {
        return [
            'id' => $department->id,
            'name' => $department->name,
            'email' => $department->email,
            'hidden_from_customers' => $department->hidden_from_customers,
            'members' => $department->members->map(fn ($member) => ['id' => $member->id, 'name' => $member->name])->all(),
            'tickets_count' => (int) $department->tickets_count,
        ];
    }
}
