<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CustomerGroup;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Customer groups (legacy customer groups): named sets used to sort and filter customers. */
class CustomerGroupController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('pick-customers');

        return response()->json(['data' => CustomerGroup::query()->withCount('customers')->orderBy('name')->get(['id', 'name'])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $group = CustomerGroup::create($request->validate(['name' => $this->nameRule()]));

        return response()->json(['data' => $group->loadCount('customers')], 201);
    }

    public function update(Request $request, int $group): JsonResponse
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $record = CustomerGroup::findOrFail($group);
        $record->update($request->validate(['name' => $this->nameRule($record->id)]));

        return response()->json(['data' => $record->loadCount('customers')]);
    }

    public function destroy(Request $request, int $group): Response
    {
        Gate::authorize(Permissions::CUSTOMERS_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        // Deleting a group only removes the label; its customers stay.
        CustomerGroup::findOrFail($group)->delete();

        return response()->noContent();
    }

    private function nameRule(?int $ignore = null): array
    {
        return ['required', 'string', 'max:100', Rule::unique('customer_groups', 'name')->ignore($ignore)];
    }
}
