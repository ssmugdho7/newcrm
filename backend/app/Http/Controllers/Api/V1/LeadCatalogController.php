<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Lead;
use App\Models\LeadSource;
use App\Models\LeadStatus;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Lead statuses and sources. Every staff member reads them; administrators edit them. */
class LeadCatalogController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);

        return response()->json(['data' => [
            'statuses' => LeadStatus::query()->orderBy('position')->orderBy('id')->get(['id', 'key', 'name', 'color', 'position', 'outcome']),
            'sources' => LeadSource::query()->orderBy('position')->orderBy('id')->get(['id', 'key', 'name', 'position']),
        ]]);
    }

    public function storeStatus(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $request->validate($this->statusRules());
        $status = DB::transaction(fn (): LeadStatus => LeadStatus::create($input + [
            'key' => $this->uniqueKey(LeadStatus::class, $input['name']),
            'position' => $this->newPosition($input['outcome']),
        ]));

        return response()->json(['data' => $status], 201);
    }

    public function updateStatus(Request $request, int $status): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = LeadStatus::findOrFail($status);
        $input = $request->validate($this->statusRules($record));
        if (in_array($record->key, LeadStatus::SYSTEM_KEYS, true) && isset($input['outcome']) && $input['outcome'] !== $record->outcome) {
            abort(409, 'Won and Lost keep their outcome. Rename them instead.');
        }
        $record->update($input);

        return response()->json(['data' => $record]);
    }

    public function destroyStatus(int $status): Response
    {
        Gate::authorize('manage-crm');
        $record = LeadStatus::findOrFail($status);
        abort_if(in_array($record->key, LeadStatus::SYSTEM_KEYS, true), 409, 'Won and Lost are needed for conversion and cannot be removed.');
        abort_if(Lead::withTrashed()->where('status', $record->key)->exists(), 409, 'Move the leads in this status first.');
        $record->delete();

        return response()->noContent();
    }

    public function storeSource(Request $request): JsonResponse
    {
        Gate::authorize('manage-crm');
        $input = $request->validate(['name' => ['required', 'string', 'max:80', Rule::unique('lead_sources', 'name')]]);
        $source = LeadSource::create($input + [
            'key' => $this->uniqueKey(LeadSource::class, $input['name']),
            'position' => (int) LeadSource::max('position') + 1,
        ]);

        return response()->json(['data' => $source], 201);
    }

    public function updateSource(Request $request, int $source): JsonResponse
    {
        Gate::authorize('manage-crm');
        $record = LeadSource::findOrFail($source);
        $record->update($request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:80', Rule::unique('lead_sources', 'name')->ignore($record->id)],
            'position' => ['sometimes', 'integer', 'between:0,1000'],
        ]));

        return response()->json(['data' => $record]);
    }

    public function destroySource(int $source): Response
    {
        Gate::authorize('manage-crm');
        $record = LeadSource::findOrFail($source);
        abort_if(Lead::withTrashed()->where('source', $record->key)->exists(), 409, 'Change the source of leads that use it first.');
        $record->delete();

        return response()->noContent();
    }

    /** A status leads are still worked in goes after the last one like it, so Won and Lost stay at the end. */
    private function newPosition(string $outcome): int
    {
        if ($outcome !== 'open') {
            return (int) LeadStatus::max('position') + 1;
        }
        $position = (int) LeadStatus::where('outcome', 'open')->max('position') + 1;
        if (LeadStatus::where('position', $position)->exists()) {
            LeadStatus::where('position', '>=', $position)->increment('position');
        }

        return $position;
    }

    /** @return array<string, mixed> */
    private function statusRules(?LeadStatus $record = null): array
    {
        $sometimes = $record === null ? [] : ['sometimes'];

        return [
            'name' => [...$sometimes, 'required', 'string', 'max:80', Rule::unique('lead_statuses', 'name')->ignore($record?->id)],
            'color' => [...$sometimes, 'required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'outcome' => [...$sometimes, 'required', 'string', Rule::in(LeadStatus::OUTCOMES)],
            'position' => ['sometimes', 'integer', 'between:0,1000'],
        ];
    }

    /** @param class-string<LeadStatus|LeadSource> $model */
    public static function uniqueKey(string $model, string $name): string
    {
        $base = Str::limit(Str::slug($name, '_'), 32, '') ?: 'item';
        $key = $base;
        for ($i = 2; $model::where('key', $key)->exists(); $i++) {
            $key = $base.'_'.$i;
        }

        return $key;
    }
}
