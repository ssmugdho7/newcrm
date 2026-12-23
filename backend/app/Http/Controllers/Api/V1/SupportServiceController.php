<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SupportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** What tickets can be about. Every staff member reads the names; administrators edit them. */
class SupportServiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        return response()->json(['data' => SupportService::query()->withCount('tickets')->orderBy('name')->get()
            ->map(fn (SupportService $row): array => ['id' => $row->id, 'name' => $row->name, 'tickets_count' => (int) $row->tickets_count])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');

        return response()->json(['data' => SupportService::create($this->input($request))->only(['id', 'name'])], 201);
    }

    public function update(Request $request, SupportService $service): JsonResponse
    {
        Gate::authorize('manage-crm');
        $service->update($this->input($request, $service));

        return response()->json(['data' => $service->only(['id', 'name'])]);
    }

    /** Its tickets stay, without a service. */
    public function destroy(Request $request, SupportService $service): Response
    {
        Gate::authorize('manage-crm');
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $service->delete();

        return response()->noContent();
    }

    /** @return array{name: string} */
    private function input(Request $request, ?SupportService $service = null): array
    {
        return $request->validate(['name' => ['required', 'string', 'max:80', Rule::unique('support_services', 'name')->ignore($service?->id)]]);
    }
}
