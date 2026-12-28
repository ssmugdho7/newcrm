<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\LeadResource;
use App\Models\Agreement;
use App\Models\Appointment;
use App\Models\CallLog;
use App\Models\CrmNotification;
use App\Models\Lead;
use App\Models\LeadNote;
use App\Models\RecordActivity;
use App\Models\RecordNote;
use App\Models\Reminder;
use App\Models\Task;
use App\Models\User;
use App\Support\Assignees;
use App\Support\CustomFieldRecord;
use App\Support\LeadList;
use App\Support\Permissions;
use App\Support\Telegram\TelegramAlerts;
use Carbon\CarbonInterface;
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

        $input = $request->validate(LeadList::rules() + ['page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', 'integer', 'between:1,500']]);
        $query = Lead::query()->visibleTo($request->user())->with(['assignees:id,name', 'customer:id,name,source_lead_id'])->withCount(['notes' => fn (Builder $notes) => RecordNote::readable($notes, $request->user()), 'files', 'tasks']);
        LeadList::apply($query, $input, $request->user());
        LeadList::sort($query, $input);
        $page = $query->paginate($input['per_page'] ?? 15)->withQueryString();
        $fields = CustomFieldRecord::columns('lead', $page->getCollection());

        return LeadResource::collection($page)->additional(['fields' => $fields]);
    }

    public function store(Request $request): LeadResource
    {
        Gate::authorize('create', Lead::class);

        $input = $request->validate(self::detailRules() + [
            'name' => ['required', 'string', 'max:255'],
            'status' => ['required', 'string', Rule::exists('lead_statuses', 'key')],
            'source' => ['required', 'string', Rule::exists('lead_sources', 'key')],
            ...Assignees::rules(),
        ]);

        $lead = DB::transaction(function () use ($input, $request) {
            $lead = new Lead(Arr::except($input, ['assignee_ids']));
            $lead->created_by = $request->user()->id;
            $lead->assigned_at = empty($input['assignee_ids']) ? null : now();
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

        $record = Lead::query()->visibleTo($request->user())->with(['assignees:id,name', 'creator:id,name', 'customer:id,name,source_lead_id'])
            ->withCount(['notes' => fn (Builder $notes) => RecordNote::readable($notes, $request->user()), 'files', 'tasks'])->findOrFail($lead);

        return (new LeadResource($record))->additional(['meta' => ['can_update' => $request->user()->can('update', $record), 'counts' => $this->counts($record, $request->user())]]);
    }

    public function update(Request $request, int $lead): LeadResource
    {
        Gate::authorize('viewAny', Lead::class);
        $record = Lead::query()->visibleTo($request->user())->findOrFail($lead);
        Gate::authorize('update', $record);

        // A status-only change (board, list), a full edit of the lead's details, or who works on it.
        $input = $request->validate([
            'status' => ['sometimes', 'required', 'string', Rule::exists('lead_statuses', 'key')],
            'source' => ['sometimes', 'required', 'string', Rule::exists('lead_sources', 'key')],
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'junk' => ['sometimes', 'boolean'],
            ...Assignees::rules($record->assignees()->pluck('users.id')->all()),
        ] + array_map(fn (array $rules) => ['sometimes', ...$rules], self::detailRules()));

        $people = Assignees::from($input);
        $added = DB::transaction(function () use ($record, $input, $people): array {
            $record->update(Arr::except($input, ['assignee_ids', 'junk']) + (isset($input['junk']) ? ['junk_at' => $input['junk'] ? $record->junk_at ?? now() : null] : []));

            return $people === null ? [] : self::assign($record, $people);
        });
        CrmNotification::send($added, $request->user(), 'lead.assigned',
            "{$request->user()->name} assigned you a lead", $record->name, "/admin/leads/{$record->id}");

        return new LeadResource($record->load('assignees:id,name'));
    }

    /**
     * Puts these people on the lead and says so in its history.
     *
     * @param  list<int>  $people
     * @return list<int> who is new on it
     */
    public static function assign(Lead $lead, array $people): array
    {
        $changes = $lead->assignees()->sync($people);
        if ($changes['attached'] !== [] || $changes['detached'] !== []) {
            $names = $lead->assignees()->orderBy('name')->pluck('name')->implode(', ');
            RecordActivity::record('lead', $lead->id, 'assigned', $names === '' ? 'Removed everyone assigned to the lead' : "Assigned the lead to {$names}");
        }
        if ($changes['attached'] !== []) {
            $lead->forceFill(['assigned_at' => now()])->save();
        }

        return $changes['attached'];
    }

    /** What is behind each tab of the lead's page. @return array<string, int> */
    private function counts(Lead $lead, User $viewer): array
    {
        return [
            'notes' => (int) $lead->notes_count,
            'files' => (int) $lead->files_count,
            'tasks' => Task::query()->visibleToStaff($viewer)->where('lead_id', $lead->id)->where('status', '!=', 'completed')->count(),
            'proposals' => $viewer->hasPermission(Permissions::SALES_VIEW) ? Agreement::query()->where('kind', 'proposal')->where('lead_id', $lead->id)->count() : 0,
            'reminders' => Reminder::query()->where('subject_type', 'lead')->where('subject_id', $lead->id)->whereNull('done_at')
                ->where(fn (Builder $mine) => $mine->where('user_id', $viewer->id)->orWhere('created_by', $viewer->id))->count(),
            'appointments' => Appointment::query()->visibleTo($viewer)->where('lead_id', $lead->id)->count(),
            'calls' => CallLog::query()->where('subject_type', 'lead')->where('subject_id', $lead->id)->count(),
        ];
    }

    public function notes(Request $request, int $lead): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);
        $record = Lead::query()->visibleTo($request->user())->findOrFail($lead);
        $notes = $record->notes()->where(fn (Builder $notes) => RecordNote::readable($notes, $request->user()))->with('author:id,name')->latest()->latest('id')->limit(200)->get();

        return response()->json(['data' => $notes->map(fn (LeadNote $note) => self::note($note, $request->user()))]);
    }

    public function addNote(Request $request, int $lead): JsonResponse
    {
        Gate::authorize('viewAny', Lead::class);
        $record = Lead::query()->visibleTo($request->user())->findOrFail($lead);
        Gate::authorize('update', $record);
        // "I contacted this lead": the note says when, and the lead remembers the latest time.
        $input = $request->validate(['body' => ['required', 'string', 'max:5000'], 'contacted_at' => ['nullable', 'date', 'before_or_equal:'.now()->addMinutes(5)->toIso8601String()]]);

        $note = DB::transaction(function () use ($record, $request, $input): LeadNote {
            $note = new LeadNote($input);
            $note->subject_id = $record->id;
            $note->user_id = $request->user()->id;
            $note->save();
            if ($note->contacted_at !== null) {
                self::contacted($record, $note->contacted_at);
            }

            return $note;
        });

        return response()->json(['data' => self::note($note->load('author:id,name'), $request->user())], 201);
    }

    public function updateNote(Request $request, int $note): JsonResponse
    {
        $record = $this->ownNote($request->user(), $note);
        $record->update($request->validate(['body' => ['required', 'string', 'max:5000']]));

        return response()->json(['data' => self::note($record->load('author:id,name'), $request->user())]);
    }

    public function deleteNote(Request $request, int $note): Response
    {
        RecordNote::query()->findOrFail($this->ownNote($request->user(), $note)->id)->moveToTrash($request->user());

        return response()->noContent();
    }

    /** Whoever wrote the note, or an administrator, can correct or remove it. */
    private function ownNote(User $user, int $note): LeadNote
    {
        Gate::authorize('viewAny', Lead::class);
        $record = LeadNote::query()->where(fn (Builder $notes) => RecordNote::readable($notes, $user))->with('lead')->whereIn('subject_id', Lead::query()->visibleTo($user)->select('id'))->findOrFail($note);
        Gate::authorize('update', $record->lead);
        abort_unless($record->user_id === $user->id || $user->isAdmin(), 403);

        return $record;
    }

    /** The lead's last contact only moves forward. */
    public static function contacted(Lead $lead, CarbonInterface $at): void
    {
        if ($lead->last_contacted_at === null || $lead->last_contacted_at->lt($at)) {
            $lead->update(['last_contacted_at' => $at]);
        }
    }

    private static function note(LeadNote $note, User $viewer): array
    {
        return [
            'contacted_at' => $note->contacted_at?->toISOString(),
            'can_edit' => $note->user_id === $viewer->id || $viewer->isAdmin(),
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
            'language' => ['nullable', 'string', 'max:40'],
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
