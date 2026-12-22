<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Lead;
use App\Models\RecordActivity;
use App\Models\SalesDocument;
use App\Support\Permissions;
use App\Support\Phrases;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** History of a lead or sales document. Staff who can open the record can read it; nobody edits it. */
class RecordActivityController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'record_type' => ['required', Rule::in(RecordActivity::TYPES)],
            'record_id' => ['required', 'integer', 'min:1'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        if ($input['record_type'] === 'lead') {
            Gate::authorize('viewAny', Lead::class);
            $id = Lead::query()->visibleTo($request->user())->findOrFail($input['record_id'])->id;
        } else {
            Gate::authorize(Permissions::SALES_VIEW);
            $id = SalesDocument::query()->where('kind', $input['record_type'])->findOrFail($input['record_id'])->id;
        }
        $page = RecordActivity::query()->where('record_type', $input['record_type'])->where('record_id', $id)
            ->with('user:id,name')->latest('created_at')->latest('id')->paginate(20);

        return response()->json([
            'data' => collect($page->items())->map(fn (RecordActivity $activity): array => [
                'id' => $activity->id,
                'action' => $activity->action,
                'summary' => Phrases::history($activity->summary),
                'actor' => $activity->user?->name ?? Phrases::label($activity->actor_name),
                'created_at' => $activity->created_at?->toISOString(),
            ]),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }
}
