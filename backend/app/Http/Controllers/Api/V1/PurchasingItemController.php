<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\PurchasingItem;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** The purchasing item list (purchasing.view to read, purchasing.manage to change). */
class PurchasingItemController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_VIEW);
        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
            'category' => ['nullable', 'string', 'max:80'],
            'show' => ['nullable', Rule::in(['active', 'retired', 'all'])],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $query = PurchasingItem::query()->with('vendor:id,name');
        match ($input['show'] ?? 'active') {
            'active' => $query->where('active', true),
            'retired' => $query->where('active', false),
            'all' => null,
        };
        if (filled($input['category'] ?? null)) {
            $query->where('category', $input['category']);
        }
        if (filled($input['q'] ?? null)) {
            $term = '%'.$input['q'].'%';
            $query->where(fn (Builder $inner) => $inner->where('name', 'like', $term)->orWhere('code', 'like', $term)->orWhere('description', 'like', $term));
        }
        $page = $query->orderBy('name')->orderBy('id')->paginate(50)->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (PurchasingItem $item) => $this->present($item))->all(),
            'meta' => [
                'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total(),
                'categories' => PurchasingItem::query()->whereNotNull('category')->distinct()->orderBy('category')->limit(200)->pluck('category')->all(),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $item = new PurchasingItem;
        $item->forceFill($this->values($request) + ['created_by' => $request->user()->id])->save();

        return response()->json(['data' => $this->present($item->load('vendor:id,name'))], 201);
    }

    public function update(Request $request, int $item): JsonResponse
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        $record = PurchasingItem::query()->findOrFail($item);
        $record->forceFill($this->values($request))->save();

        return response()->json(['data' => $this->present($record->load('vendor:id,name'))]);
    }

    /** Orders keep their own copy of each line, so deleting an item never changes an order. */
    public function destroy(Request $request, int $item): Response
    {
        Gate::authorize(Permissions::PURCHASING_MANAGE);
        if ($request->input('confirmation') !== 'DELETE') {
            throw ValidationException::withMessages(['confirmation' => 'Type DELETE exactly to delete this item.']);
        }
        PurchasingItem::query()->findOrFail($item)->delete();

        return response()->noContent();
    }

    private function values(Request $request): array
    {
        $input = $request->validate([
            'code' => ['nullable', 'string', 'max:60'],
            'name' => ['required', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:2000'],
            'category' => ['nullable', 'string', 'max:80'],
            'unit' => ['nullable', 'string', 'max:30'],
            'cost_cents' => ['required', 'integer', 'min:0', 'max:1000000000'],
            'vendor_id' => ['nullable', 'integer', Rule::exists('vendors', 'id')->whereNull('deleted_at')],
            'active' => ['sometimes', 'boolean'],
        ]);
        $clean = fn (?string $value): ?string => filled($value) ? trim($value) : null;

        return [
            'code' => $clean($input['code'] ?? null), 'name' => trim($input['name']), 'description' => $clean($input['description'] ?? null),
            'category' => $clean($input['category'] ?? null), 'unit' => $clean($input['unit'] ?? null), 'cost_cents' => (int) $input['cost_cents'],
            'vendor_id' => $input['vendor_id'] ?? null, 'active' => (bool) ($input['active'] ?? true),
        ];
    }

    /** @return array<string, mixed> */
    private function present(PurchasingItem $item): array
    {
        return [
            'id' => $item->id, 'code' => $item->code, 'name' => $item->name, 'description' => $item->description, 'category' => $item->category,
            'unit' => $item->unit, 'cost_cents' => $item->cost_cents, 'active' => $item->active,
            'vendor' => $item->vendor ? ['id' => $item->vendor->id, 'name' => $item->vendor->name] : null,
        ];
    }
}
