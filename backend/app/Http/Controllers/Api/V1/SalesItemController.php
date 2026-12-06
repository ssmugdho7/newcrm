<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\SalesItem;
use App\Models\SalesItemGroup;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * The price list. Reading needs sales.view (the price list is part of sales); adding, changing and
 * deleting items and groups needs sales.manage, the same grant that writes estimates and invoices.
 */
class SalesItemController extends Controller
{
    /** ?q= matches every word in the name or details; ?group= filters (0 = no group); ?status=all|inactive. */
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_VIEW);
        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'group' => ['nullable', 'integer', 'min:0'],
            'status' => ['nullable', Rule::in(['active', 'inactive', 'all'])],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', Rule::in([25, 50])],
        ]);
        $query = SalesItem::query()->with('group:id,name');
        match ($input['status'] ?? 'active') {
            'active' => $query->where('active', true),
            'inactive' => $query->where('active', false),
            default => null,
        };
        if (isset($input['group'])) {
            (int) $input['group'] === 0 ? $query->whereNull('sales_item_group_id') : $query->where('sales_item_group_id', (int) $input['group']);
        }
        $words = array_slice(array_filter(preg_split('/\s+/u', trim((string) ($input['q'] ?? ''))) ?: []), 0, 6);
        foreach ($words as $word) {
            $like = '%'.addcslashes($word, '\\%_').'%';
            $query->where(fn (Builder $inner) => $inner->where('description', 'like', $like)->orWhere('long_description', 'like', $like));
        }
        $page = $query->orderBy('description')->orderBy('id')->paginate($input['per_page'] ?? 25)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (SalesItem $item) => $this->present($item))->all(),
            'groups' => SalesItemGroup::query()->withCount('items')->orderBy('name')->get()
                ->map(fn (SalesItemGroup $group) => ['id' => $group->id, 'name' => $group->name, 'items_count' => $group->items_count])->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
            'can_manage' => Gate::allows(Permissions::SALES_MANAGE),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $item = SalesItem::query()->create($this->input($request) + ['created_by' => $request->user()->id]);

        return response()->json(['data' => $this->present($item->load('group:id,name'))], 201);
    }

    public function update(Request $request, SalesItem $item): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $item->update($this->input($request));

        return response()->json(['data' => $this->present($item->load('group:id,name'))]);
    }

    /** Documents keep their lines: an item is copied into a document, never linked. */
    public function destroy(Request $request, SalesItem $item): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $item->delete();

        return response()->noContent();
    }

    public function storeGroup(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $group = SalesItemGroup::query()->create($this->groupInput($request));

        return response()->json(['data' => ['id' => $group->id, 'name' => $group->name, 'items_count' => 0]], 201);
    }

    public function updateGroup(Request $request, SalesItemGroup $group): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $group->update($this->groupInput($request, $group));

        return response()->json(['data' => ['id' => $group->id, 'name' => $group->name, 'items_count' => $group->items()->count()]]);
    }

    /** Its items stay in the price list, with no group. */
    public function destroyGroup(Request $request, SalesItemGroup $group): Response
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        $group->items()->update(['sales_item_group_id' => null]);
        $group->delete();

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    private function input(Request $request): array
    {
        $input = $request->validate([
            'description' => ['required', 'string', 'max:200'],
            'long_description' => ['nullable', 'string', 'max:2000'],
            'unit' => ['nullable', 'string', 'max:40'],
            'rate_cents' => ['required', 'integer', 'between:0,1000000000'],
            'sales_item_group_id' => ['nullable', 'integer', Rule::exists('sales_item_groups', 'id')],
            'active' => ['sometimes', 'boolean'],
        ]);

        return [
            'description' => trim($input['description']),
            'long_description' => filled($input['long_description'] ?? null) ? trim($input['long_description']) : null,
            'unit' => filled($input['unit'] ?? null) ? trim($input['unit']) : null,
            'rate_cents' => $input['rate_cents'],
            'sales_item_group_id' => $input['sales_item_group_id'] ?? null,
            'active' => (bool) ($input['active'] ?? true),
        ];
    }

    /** @return array{name: string} */
    private function groupInput(Request $request, ?SalesItemGroup $group = null): array
    {
        $input = $request->validate(['name' => ['required', 'string', 'max:120', Rule::unique('sales_item_groups', 'name')->ignore($group?->id)]]);

        return ['name' => trim($input['name'])];
    }

    /** @return array<string, mixed> */
    private function present(SalesItem $item): array
    {
        return [
            'id' => $item->id,
            'description' => $item->description,
            'long_description' => $item->long_description,
            'unit' => $item->unit,
            'rate_cents' => $item->rate_cents,
            'active' => $item->active,
            'group' => $item->group ? ['id' => $item->group->id, 'name' => $item->group->name] : null,
        ];
    }
}
