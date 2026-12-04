<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class TrashController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $types = config('crm_trash.types');
        $input = $request->validate([
            'type' => ['sometimes', 'string', Rule::in(array_keys($types))],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $type = $input['type'] ?? 'lead';
        $definition = $types[$type];
        $records = $definition['model']::onlyTrashed()
            ->with('deletedBy:id,name')
            ->orderByDesc('deleted_at')
            ->orderByDesc('id')
            ->paginate(20)
            ->through(fn ($record) => [
                'id' => $record->getKey(),
                'type' => $type,
                'title' => $record->getAttribute($definition['title_column']),
                'deleted_at' => $record->deleted_at->toISOString(),
                'deleted_by' => $record->deletedBy?->name,
            ]);

        return response()->json([
            'data' => $records->items(),
            'meta' => [
                'current_page' => $records->currentPage(),
                'last_page' => $records->lastPage(),
                'total' => $records->total(),
            ],
            'types' => collect($types)->map(fn ($entry, $key) => [
                'value' => $key,
                'label' => $entry['label'],
            ])->values(),
        ]);
    }

    public function restore(string $type, int $id): Response
    {
        Gate::authorize('manage-crm');
        $types = config('crm_trash.types');
        abort_unless(isset($types[$type]), 404);

        DB::transaction(function () use ($types, $type, $id): void {
            $record = $types[$type]['model']::onlyTrashed()->lockForUpdate()->findOrFail($id);
            $record->restoreFromTrash();
        });

        return response()->noContent();
    }
}
