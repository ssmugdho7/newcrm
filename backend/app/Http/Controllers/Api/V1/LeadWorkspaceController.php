<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\LeadSource;
use App\Models\LeadStatus;
use App\Models\RecordActivity;
use App\Models\RecordTag;
use App\Models\User;
use App\Support\Assignees;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\CustomFieldRecord;
use App\Support\LeadList;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** The Leads page around the leads themselves, as in the legacy CRM: counters, the CSV file and changing many at once. */
class LeadWorkspaceController extends Controller
{
    private const EXPORT_LIMIT = 5000;

    private const CHANGES = ['status', 'source', 'last_contacted_at', 'assignee_ids', 'tags', 'is_public', 'junk'];

    public function summary(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);
        $user = $request->user();
        $used = Lead::query()->visibleTo($user)->whereNull('junk_at')->toBase()->selectRaw('status, count(*) as leads, coalesce(sum(value_cents), 0) as value')->groupBy('status')->get()->keyBy('status');
        $states = collect(LeadList::STATES)->mapWithKeys(function (string $state) use ($user): array {
            $query = Lead::query()->visibleTo($user);
            LeadList::state($query, $state, $user);

            return [$state => $query->count()];
        });

        return response()->json(['data' => [
            'total' => (int) $used->sum('leads'),
            'states' => $states,
            'statuses' => LeadStatus::query()->orderBy('position')->orderBy('id')->get()->map(fn (LeadStatus $status): array => [
                'key' => $status->key, 'count' => (int) ($used[$status->key]->leads ?? 0), 'value_cents' => (int) ($used[$status->key]->value ?? 0),
            ]),
            'tags' => Lead::query()->visibleTo($user)->whereNotNull('tags')->latest('id')->limit(2000)->pluck('tags')->flatten()->unique()->sort(SORT_NATURAL | SORT_FLAG_CASE)->values()->take(300),
        ]]);
    }

    /** The list as a CSV file for Excel or Google Sheets, with the filters that are on. */
    public function export(Request $request): Response
    {
        Gate::authorize('viewAny', Lead::class);
        $input = $request->validate(LeadList::rules() + ['ids' => ['sometimes', 'array', 'list', 'max:500'], 'ids.*' => ['integer']]);
        $query = Lead::query()->visibleTo($request->user())->with('assignees:id,name');
        LeadList::apply($query, $input, $request->user());
        if (isset($input['ids'])) {
            $query->whereKey($input['ids']);
        }
        LeadList::sort($query, $input);
        $rows = $query->limit(self::EXPORT_LIMIT)->get();
        $fields = CustomFieldRecord::columns('lead', $rows);
        [$statuses, $sources] = [LeadStatus::query()->pluck('name', 'key'), LeadSource::query()->pluck('name', 'key')];
        $time = fn ($at): ?string => $at?->setTimezone(BusinessDay::ZONE)->format('Y-m-d H:i');
        $lines = [['#', 'Name', 'Company', 'Position', 'Email', 'Phone', 'Lead value', 'Tags', 'Assigned', 'Status', 'Source', 'Last contact', 'Created', 'Address', 'City', 'State', 'ZIP code', 'Country', 'Website', 'Description', ...$fields->pluck('name')]];
        foreach ($rows as $row) {
            $values = (array) $row->field_values;
            $lines[] = [$row->id, $row->name, $row->company, $row->title, $row->email, $row->phone, $row->value_cents === null ? null : number_format($row->value_cents / 100, 2, '.', ''),
                implode(', ', $row->tags ?? []), $row->assignees->pluck('name')->implode(', '), $statuses[$row->status] ?? $row->status, $sources[$row->source] ?? $row->source, $time($row->last_contacted_at), $time($row->created_at),
                $row->address, $row->city, $row->state, $row->zip, $row->country, $row->website, $row->description, ...$fields->map(fn (array $field) => $values[$field['id']] ?? null)];
        }

        return CsvFile::download('leads', $lines);
    }

    /** Changes many leads at once. A lead this person can only look at stays as it is and is counted. */
    public function bulk(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);
        $input = $request->validate([
            'ids' => ['required', 'array', 'list', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
            'delete' => ['sometimes', 'boolean'],
            'confirmation' => ['required_if_accepted:delete', Rule::in(['DELETE'])],
            'status' => ['sometimes', 'required', 'string', Rule::exists('lead_statuses', 'key')],
            'source' => ['sometimes', 'required', 'string', Rule::exists('lead_sources', 'key')],
            'last_contacted_at' => ['sometimes', 'required', 'date'],
            'is_public' => ['sometimes', 'boolean'],
            'junk' => ['sometimes', 'boolean'],
            // Added to the ones the lead has.
            'tags' => ['sometimes', 'array', 'list', 'max:20'],
            'tags.*' => ['string', 'max:40'],
            // Takes the place of whoever is on it.
            ...Assignees::rules(),
        ]);
        $deleting = (bool) ($input['delete'] ?? false);
        if ($deleting) {
            Gate::authorize(Permissions::LEADS_DELETE);
        } elseif (array_intersect(self::CHANGES, array_keys($input)) === []) {
            throw ValidationException::withMessages(['ids' => 'Choose what to change.']);
        }
        $user = $request->user();
        $ids = Lead::query()->visibleTo($user)->whereKey($input['ids'])->orderBy('id')->pluck('id');
        $changed = $ids->filter(fn (int $id): bool => DB::transaction(function () use ($id, $input, $user, $deleting): bool {
            $lead = Lead::query()->lockForUpdate()->findOrFail($id);
            if ($deleting) {
                $lead->moveToTrash($user);

                return true;
            }
            if (! $user->can('update', $lead)) {
                return false;
            }
            $this->change($lead, $input, $user);

            return true;
        }))->count();

        return response()->json(['data' => ['changed' => $changed, 'kept' => $ids->count() - $changed]]);
    }

    /** @param array<string, mixed> $input */
    private function change(Lead $lead, array $input, User $user): void
    {
        $values = array_intersect_key($input, array_flip(['status', 'source', 'last_contacted_at', 'is_public']));
        if (isset($input['junk'])) {
            $values['junk_at'] = $input['junk'] ? $lead->junk_at ?? now() : null;
        }
        if (! empty($input['tags'])) {
            $values['tags'] = array_slice(RecordTag::clean([...($lead->tags ?? []), ...$input['tags']]), 0, 20);
        }
        $lead->update($values);
        if (! empty($input['assignee_ids'])) {
            CrmNotification::send(LeadController::assign($lead, array_map(intval(...), $input['assignee_ids'])), $user, 'lead.assigned', "{$user->name} assigned you a lead", $lead->name, "/admin/leads/{$lead->id}");
        }
    }

    /** What somebody writes in the lead's history themselves, such as "Drove by the property". */
    public function activity(Request $request, int $lead): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);
        $record = Lead::query()->visibleTo($request->user())->findOrFail($lead);
        Gate::authorize('update', $record);
        $input = $request->validate(['summary' => ['required', 'string', 'max:290']]);
        RecordActivity::record('lead', $record->id, 'note', trim($input['summary']));

        return response()->json(['data' => ['id' => $record->id]], 201);
    }
}
