<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** The company's own expense categories. Every staff member reads their names; administrators edit them. */
class ExpenseCategoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $used = Expense::withTrashed()->toBase()->selectRaw('category, count(*) as expenses')->groupBy('category')->pluck('expenses', 'category');

        return response()->json(['data' => ExpenseCategory::query()->orderBy('position')->orderBy('id')->get()->map(fn (ExpenseCategory $row): array => [
            'id' => $row->id, 'key' => $row->key, 'name' => $row->name,
            'can_delete' => ! isset($used[$row->key]) && ! in_array($row->key, Expense::FIXED_CATEGORIES, true),
        ])]);
    }

    public function store(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $row = new ExpenseCategory($request->validate($this->rules()) + ['position' => (int) ExpenseCategory::max('position') + 1]);
        $row->forceFill(['key' => self::key($row->name)])->save();

        return response()->json(['data' => $row->only(['id', 'key', 'name'])], 201);
    }

    public function update(Request $request, int $category): JsonResponse
    {
        Gate::authorize('manage-crm');
        $row = ExpenseCategory::query()->findOrFail($category);
        $row->update($request->validate($this->rules($row)));

        return response()->json(['data' => $row->only(['id', 'key', 'name'])]);
    }

    /** The categories in the order they were moved into. */
    public function order(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $ids = $request->validate(['ids' => ['required', 'array', 'list', 'max:100'], 'ids.*' => ['integer', 'distinct', 'exists:expense_categories,id']])['ids'];
        DB::transaction(function () use ($ids): void {
            foreach ($ids as $position => $id) {
                ExpenseCategory::query()->whereKey($id)->update(['position' => $position + 1]);
            }
        });

        return $this->index($request);
    }

    public function destroy(int $category): Response
    {
        Gate::authorize('manage-crm');
        $row = ExpenseCategory::query()->findOrFail($category);
        abort_if(in_array($row->key, Expense::FIXED_CATEGORIES, true), 409, 'Purchase orders and vendor bills use this category, so it stays. You can rename it.');
        abort_if(Expense::withTrashed()->where('category', $row->key)->exists(), 409, 'Move the expenses in this category first. Expenses in Trash count too.');
        $row->delete();

        return response()->noContent();
    }

    /** A short word for a new category that no other has. */
    public static function key(string $name): string
    {
        $base = substr(Str::slug($name, '_') ?: 'category', 0, 24);
        for ($key = $base, $next = 2; ExpenseCategory::query()->where('key', $key)->exists(); $next++) {
            $key = "{$base}_{$next}";
        }

        return $key;
    }

    /** @return array<string, mixed> */
    private function rules(?ExpenseCategory $row = null): array
    {
        return ['name' => ['required', 'string', 'max:80', Rule::unique('expense_categories', 'name')->ignore($row?->id)]];
    }
}
