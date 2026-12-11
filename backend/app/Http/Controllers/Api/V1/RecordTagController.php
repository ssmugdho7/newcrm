<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\RecordTag;
use App\Models\SupportTicket;
use App\Models\User;
use App\Support\CustomFieldRecord;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Staff tags on a record. Seeing and changing them follows the record's own page. */
class RecordTagController extends Controller
{
    /** The sales and agreements lists mix kinds, so their filter offers the tags of every kind they show. */
    private const GROUPS = ['sales' => ['estimate', 'invoice', 'credit_note'], 'agreements' => ['contract', 'proposal']];

    public function show(Request $request): JsonResponse
    {
        [$type, $id, $editable] = $this->record($request);

        return response()->json(['data' => RecordTag::of($type, $id), 'meta' => ['editable' => $editable]]);
    }

    public function update(Request $request): JsonResponse
    {
        [$type, $id, $editable] = $this->record($request);
        abort_unless($editable, 403);
        $input = $request->validate([
            'tags' => ['present', 'array', 'list', 'max:'.RecordTag::MAX],
            'tags.*' => ['string', 'max:40'],
        ]);
        RecordTag::replace($type, $id, RecordTag::clean($input['tags']));

        return response()->json(['data' => RecordTag::of($type, $id), 'meta' => ['editable' => true]]);
    }

    /** Tags already used on this kind of record, for suggestions and the list filter. */
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(['record_type' => ['required', Rule::in([...array_keys(RecordTag::RECORDS), ...array_keys(self::GROUPS)])]]);
        $types = self::GROUPS[$input['record_type']] ?? [$input['record_type']];
        $this->canList($request->user(), $types[0]);
        $tags = RecordTag::query()->whereIn('record_type', $types)
            ->selectRaw('tag, count(*) as uses')->groupBy('tag')->orderBy('tag')->limit(300)->get();

        return response()->json(['data' => $tags->map(fn ($row) => ['tag' => $row->tag, 'uses' => (int) $row->uses])]);
    }

    /** @return array{string, int, bool} */
    private function record(Request $request): array
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'record_type' => ['required', Rule::in(array_keys(RecordTag::RECORDS))],
            'record_id' => ['required', 'integer', 'min:1'],
        ]);
        $user = $request->user();
        $type = $input['record_type'];
        $id = (int) $input['record_id'];
        if ($type === 'ticket') {
            return [$type, SupportTicket::query()->visibleTo($user)->findOrFail($id)->id, true];
        }
        $record = CustomFieldRecord::forStaff($user, $type, $id);

        return [$type, $record->id, $record->editable];
    }

    private function canList(User $user, string $type): void
    {
        match ($type) {
            'customer' => Gate::authorize('pick-customers'),
            'estimate', 'invoice', 'credit_note', 'contract', 'proposal' => Gate::authorize(Permissions::SALES_VIEW),
            default => null,
        };
    }
}
