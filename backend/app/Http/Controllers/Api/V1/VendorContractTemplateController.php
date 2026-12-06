<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\VendorContractTemplate;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Subcontract templates: purchasing.view reads them, purchasing.manage writes them. */
class VendorContractTemplateController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);

        return response()->json(['data' => VendorContractTemplate::query()->orderBy('name')->get(['id', 'name', 'body', 'updated_at'])->all(),
            'placeholders' => VendorContractTemplate::PLACEHOLDERS]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $template = new VendorContractTemplate;
        $template->forceFill($this->validated($request) + ['created_by' => $request->user()->id])->save();

        return response()->json(['data' => $template->only(['id', 'name', 'body'])], 201);
    }

    public function update(Request $request, VendorContractTemplate $template): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $template->forceFill($this->validated($request))->save();

        return response()->json(['data' => $template->only(['id', 'name', 'body'])]);
    }

    /** Contracts written from it keep their own copy of the text. */
    public function destroy(Request $request, VendorContractTemplate $template): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $template->delete();

        return response()->noContent();
    }

    /** @return array{name: string, body: string} */
    private function validated(Request $request): array
    {
        $input = $request->validate(['name' => ['required', 'string', 'max:120'], 'body' => ['required', 'string', 'max:60000']]);

        return ['name' => trim($input['name']), 'body' => trim($input['body'])];
    }
}
