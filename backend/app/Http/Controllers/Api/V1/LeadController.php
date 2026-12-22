<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\LeadResource;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\LeadNote;
use App\Models\RecordActivity;
use App\Support\AssignableStaff;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class LeadController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        Gate::authorize('viewAny', Lead::class);

        $input = $request->validate([
            'q' => ['nullable', 'string', 'max:150'],
            'status' => ['nullable', 'string', Rule::exists('lead_statuses', 'key')],
            'source' => ['nullable', 'string', Rule::exists('lead_sources', 'key')],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);

        $query = Lead::query()->visibleTo($request->user())->with('assignees:id,name');

        foreach (['status', 'source'] as $filter) {
            if (! empty($input[$filter])) {
                $query->where($filter, $input[$filter]);
            }
        }

        if (($input['q'] ?? '') !== '') {
            $match = '%'.$input['q'].'%';
            $query->where(fn (Builder $search) => $search
                ->whereLike('name', $match)
                ->orWhereLike('email', $match)
                ->orWhereLike('phone', $match)
                ->orWhereLike('company', $match));
        }

        return LeadResource::collection($query->latest('id')->paginate(15)->withQueryString());
    }

    public function store(Request $request): LeadResource
    {
        Gate::authorize('create', Lead::class);

        $input = $request->validate(self::detailRules() + [
            'name' => ['required', 'string', 'max:255'],
            'status' => ['required', 'string', Rule::exists('lead_statuses', 'key')],
            'source' => ['required', 'string', Rule::exists('lead_sources', 'key')],
            ...AssignableStaff::rules(),
        ]);

        $lead = DB::transaction(function () use ($input, $request) {
            $lead = new Lead(Arr::except($input, ['assignee_ids']));
            $lead->created_by = $request->user()->id;
            $lead->save();
            $lead->assignees()->attach($input['assignee_ids'] ?? []);

            return $lead;
        });
        CrmNotification::send($input['assignee_ids'] ?? [], $request->user(), 'lead.assigned',
            "{$request->user()->name} assigned you a lead", $lead->name, "/admin/leads/{$lead->id}");
        TelegramAlerts::lead($lead, "Added by {$request->user()->name}");

        return new LeadResource($lead->load('assignees:id,name'));
    }

    public function show(Request $request, int $lead): LeadResource
    {
        Gate::authorize('viewAny', Lead::class);

        $record = Lead::query()->visibleTo($request->user())->with('assignees:id,name')->findOrFail($lead);

        return (new LeadResource($record))->additional(['meta' => ['can_update' => $request->user()->can('update', $record)]]);
    }

    public function update(Request $request, int $lead): LeadResource
    {
        Gate::authorize('viewAny', Lead::class);
        $record = Lead::query()->visibleTo($request->user())->findOrFail($lead);
        Gate::authorize('update', $record);

        // A status-only change (board, list), a full edit of the lead's details, or who it's assigned to.
        $input = $request->validate([
            'status' => ['sometimes', 'required', 'string', Rule::exists('lead_statuses', 'key')],
            'source' => ['sometimes', 'required', 'string', Rule::exists('lead_sources', 'key')],
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            ...AssignableStaff::rules(),
        ] + array_map(fn (array $rules) => ['sometimes', ...$rules], self::detailRules()));

        $added = DB::transaction(function () use ($record, $input): array {
            $record->update(Arr::except($input, ['assignee_ids']));

            return array_key_exists('assignee_ids', $input) ? $this->assign($record, $input['assignee_ids']) : [];
        });
        CrmNotification::send($added, $request->user(), 'lead.assigned',
            "{$request->user()->name} assigned you a lead", $record->name, "/admin/leads/{$record->id}");

        return new LeadResource($record->load('assignees:id,name'));
    }

    /**
     * Sets who a lead is assigned to and notes the change in its history.
     *
     * @param  list<int>  $chosen
     * @return list<int> the people who are new on it
     */
    private function assign(Lead $lead, array $chosen): array
    {
        $changes = $lead->assignees()->sync($chosen);
        if ($changes['attached'] !== [] || $changes['detached'] !== []) {
            $names = $lead->assignees()->orderBy('name')->pluck('name')->implode(', ');
            RecordActivity::record('lead', $lead->id, 'assigned', $names === '' ? 'Unassigned the lead' : "Assigned the lead to {$names}");
        }

        return $changes['attached'];
    }

    public function notes(Request $request, int $lead): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);
        $record = Lead::query()->visibleTo($request->user())->findOrFail($lead);
        $notes = $record->notes()->with('author:id,name')->latest('id')->limit(200)->get();

        return response()->json(['data' => $notes->map(fn (LeadNote $note) => self::note($note))]);
    }

    public function addNote(Request $request, int $lead): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);
        $record = Lead::query()->visibleTo($request->user())->findOrFail($lead);
        Gate::authorize('update', $record);
        $input = $request->validate(['body' => ['required', 'string', 'max:5000']]);

        $note = new LeadNote(['body' => $input['body']]);
        $note->lead_id = $record->id;
        $note->author_id = $request->user()->id;
        $note->save();

        return response()->json(['data' => self::note($note->load('author:id,name'))], 201);
    }

    private static function note(LeadNote $note): array
    {
        return [
            'id' => $note->id,
            'body' => $note->body,
            'author' => $note->author?->name ?? 'Former user',
            'created_at' => $note->created_at->toISOString(),
        ];
    }

    /** @return array<string, list<mixed>> */
    public static function detailRules(): array
    {
        return [
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'company' => ['nullable', 'string', 'max:200'],
            'title' => ['nullable', 'string', 'max:100'],
            'website' => ['nullable', 'string', 'max:255'],
            'address' => ['nullable', 'string', 'max:1000'],
            'city' => ['nullable', 'string', 'max:100'],
            'state' => ['nullable', 'string', 'max:100'],
            'zip' => ['nullable', 'string', 'max:20'],
            'country' => ['nullable', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:10000'],
            'value_cents' => ['nullable', 'integer', 'between:0,100000000000'],
            'tags' => ['nullable', 'array', 'list', 'max:20'],
            'tags.*' => ['string', 'max:40', 'distinct'],
            'is_public' => ['boolean'],
            'last_contacted_at' => ['nullable', 'date'],
        ];
    }

    public function destroy(Request $request, int $lead): Response
    {
        Gate::authorize(Permissions::LEADS_DELETE);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);

        DB::transaction(function () use ($request, $lead): void {
            $record = Lead::query()->lockForUpdate()->findOrFail($lead);
            $record->moveToTrash($request->user());
        });

        return response()->noContent();
    }
}
