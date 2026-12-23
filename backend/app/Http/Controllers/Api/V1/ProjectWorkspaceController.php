<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Agreement;
use App\Models\Appointment;
use App\Models\CrmNotification;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\DocumentNumberSequence;
use App\Models\Expense;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectChangeOrder;
use App\Models\ProjectMilestone;
use App\Models\ProjectStatus;
use App\Models\RecordActivity;
use App\Models\RecordNote;
use App\Models\RecordTag;
use App\Models\Reminder;
use App\Models\SalesDocument;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\TimeEntry;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\CustomFieldRecord;
use App\Support\LineItems;
use App\Support\Permissions;
use App\Support\ProjectList;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The Projects page and one project's page around the project itself, as in the legacy CRM: counters, the CSV file,
 * changing many at once, moving a project along, its timeline, copying it, its money and invoicing its work.
 */
class ProjectWorkspaceController extends Controller
{
    private const EXPORT_LIMIT = 5000;

    private const TIMELINE_LIMIT = 300;

    public function summary(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $count = function (string $state) use ($user): int {
            $query = Project::query()->forStaff($user);
            ProjectList::state($query, $state, $user);

            return $query->count();
        };
        $used = Project::query()->forStaff($user)->toBase()->selectRaw('project_status_id, status, count(*) as projects')->groupBy('project_status_id', 'status')->get();
        $live = Project::query()->forStaff($user)->where('status', '!=', 'cancelled');

        return response()->json(['data' => [
            'total' => Project::query()->forStaff($user)->count(),
            'states' => collect(ProjectList::STATES)->mapWithKeys(fn (string $state): array => [$state => $count($state)]),
            'statuses' => ProjectStatus::query()->orderBy('position')->orderBy('id')->get(['id', 'name', 'phase', 'color'])
                ->map(fn (ProjectStatus $status): array => $status->only(['id', 'name', 'phase', 'color']) + ['count' => (int) $used->where('project_status_id', $status->id)->sum('projects')]),
            // Projects nobody gave one of the company's statuses yet, by phase.
            'unset' => (object) $used->whereNull('project_status_id')->mapWithKeys(fn (object $row): array => [$row->status => (int) $row->projects])->all(),
            'value_cents' => Project::showsMoney($user) ? (int) (clone $live)->sum('cost_cents') : null,
            'billed_cents' => $user->hasPermission(Permissions::SALES_VIEW)
                ? (int) SalesDocument::query()->where('kind', 'invoice')->where('status', 'published')->whereIn('project_id', $live->select('id'))->sum('total_cents') : null,
        ]]);
    }

    /** The list as a CSV file for Excel or Google Sheets, with the filters that are on. */
    public function export(Request $request): Response
    {
        $user = $this->staff($request);
        $input = $request->validate(ProjectList::rules() + ['ids' => ['sometimes', 'array', 'list', 'max:500'], 'ids.*' => ['integer']]);
        $query = self::filtered($user, $input)->with(['customerAccount:id,name', 'members:id,name', 'projectStatus'])->withProgress();
        if (isset($input['ids'])) {
            $query->whereKey($input['ids']);
        }
        ProjectList::sort($query, $input);
        $rows = $query->limit(self::EXPORT_LIMIT)->get();
        $fields = CustomFieldRecord::columns('project', $rows);
        $tags = RecordTag::namesFor('project', $rows->pluck('id')->all());
        $money = Project::showsMoney($user);
        $lines = [['#', 'Project', 'Customer', 'Tags', 'Start date', 'Deadline', 'Members', 'Status', 'Progress %', 'Billing', ...($money ? ['Total cost', 'Hourly rate'] : []), 'Estimated hours', ...$fields->pluck('name')]];
        $dollars = fn (?int $cents): ?string => $cents === null ? null : number_format($cents / 100, 2, '.', '');
        foreach ($rows as $row) {
            $values = (array) $row->field_values;
            $lines[] = [$row->id, $row->name, $row->customerAccount?->name, implode(', ', $tags[$row->id] ?? []), $row->starts_on?->toDateString(), $row->deadline_on?->toDateString(),
                $row->members->pluck('name')->implode(', '), $row->statusName(), $row->progressPercent(), str_replace('_', ' ', $row->billing_type),
                ...($money ? [$dollars($row->cost_cents), $dollars($row->rate_cents)] : []), $row->estimated_hours, ...$fields->map(fn (array $field) => $values[$field['id']] ?? null)];
        }

        return CsvFile::download('projects', $lines);
    }

    /** Every project with a date, for the timeline over all of them. */
    public function timelines(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate(ProjectList::rules());
        $query = self::filtered($user, $input)->with(['customerAccount:id,name', 'projectStatus'])->withProgress()
            ->where(fn (Builder $dated) => $dated->whereNotNull('starts_on')->orWhereNotNull('deadline_on'));
        $total = $query->count();
        ProjectList::sort($query, $input + ['sort' => 'starts_on']);

        return response()->json(['data' => $query->limit(self::TIMELINE_LIMIT)->get()->map(fn (Project $row): array => [
            'id' => $row->id, 'name' => $row->name, 'customer' => $row->customerAccount?->name, 'phase' => $row->status, 'color' => $row->projectStatus?->color, 'status' => $row->statusName(),
            'starts_on' => $row->starts_on?->toDateString(), 'ends_on' => $row->deadline_on?->toDateString(), 'progress' => $row->progressPercent(),
        ]), 'meta' => ['total' => $total]]);
    }

    /** Changes many projects at once. One that can't be finished yet stays where it is and is counted. */
    public function bulk(Request $request): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $request->validate([
            'ids' => ['required', 'array', 'list', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
            'action' => ['required', Rule::in(['status', 'delete'])],
            'project_status_id' => ['required_if:action,status', 'integer', 'exists:project_statuses,id'],
            'confirmation' => ['required_if:action,delete', Rule::in(['DELETE'])],
        ]);
        $status = $input['action'] === 'status' ? ProjectStatus::query()->findOrFail($input['project_status_id']) : null;
        $ids = Project::query()->whereKey($input['ids'])->orderBy('id')->pluck('id');
        $changed = $ids->filter(fn (int $id): bool => DB::transaction(function () use ($id, $status, $request): bool {
            $project = Project::query()->lockForUpdate()->findOrFail($id);
            if ($status === null) {
                $project->moveToTrash($request->user());

                return true;
            }
            try {
                $this->move($project, $status, $request->user());
            } catch (ValidationException) {
                return false;
            }

            return true;
        }))->count();

        return response()->json(['data' => ['changed' => $changed, 'kept' => $ids->count() - $changed]]);
    }

    /** Moves one project to another status. When it is finished, its open tasks can be finished with it. */
    public function status(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $request->validate(['project_status_id' => ['required', 'integer', 'exists:project_statuses,id'], 'finish_tasks' => ['sometimes', 'boolean']]);
        $record = DB::transaction(function () use ($request, $project, $input): Project {
            $record = Project::query()->lockForUpdate()->findOrFail($project);
            $status = ProjectStatus::query()->findOrFail($input['project_status_id']);
            $this->move($record, $status, $request->user());
            if ($status->phase === 'completed' && ($input['finish_tasks'] ?? false)) {
                $done = $record->tasks()->where('status', '!=', 'completed')->update(['status' => 'completed', 'completed_at' => now(), 'updated_at' => now()]);
                if ($done > 0) {
                    ProjectActivity::record($record->id, $request->user(), 'task.status', $done === 1 ? 'finished 1 open task with the project' : "finished {$done} open tasks with the project");
                }
            }

            return $record;
        });

        return $this->one($request, $record);
    }

    /** New dates, and why. The reason alone is a delay note. Both stay in the project's activity. */
    public function timeline(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $request->validate([
            'starts_on' => ['nullable', 'date_format:Y-m-d'],
            'deadline_on' => ['nullable', 'date_format:Y-m-d', ...($request->filled('starts_on') ? ['after_or_equal:starts_on'] : [])],
            'reason' => ['nullable', 'string', 'max:200'],
        ]);
        $record = DB::transaction(function () use ($request, $project, $input): Project {
            $record = Project::query()->lockForUpdate()->findOrFail($project);
            $before = [$record->starts_on, $record->deadline_on];
            $record->update(['starts_on' => $input['starts_on'] ?? null, 'deadline_on' => $input['deadline_on'] ?? null]);
            $lines = array_filter([$this->moved($before[0], $record->starts_on, 'start date'), $this->moved($before[1], $record->deadline_on, 'deadline')]);
            $reason = trim((string) ($input['reason'] ?? ''));
            if ($lines === [] && $reason === '') {
                throw ValidationException::withMessages(['reason' => 'Change a date or write what is holding the project up.']);
            }
            foreach ($lines as $line) {
                ProjectActivity::record($record->id, $request->user(), 'project.timeline', $line);
            }
            if ($reason !== '') {
                ProjectActivity::record($record->id, $request->user(), 'project.delay', "noted a delay: {$reason}");
            }

            return $record;
        });

        return $this->one($request, $record);
    }

    /** Keeps a project at hand for this person only. */
    public function pin(Request $request, int $project): JsonResponse
    {
        $user = $this->staff($request);
        $pinned = $request->validate(['pinned' => ['required', 'boolean']])['pinned'];
        $record = Project::query()->forStaff($user)->findOrFail($project);
        $pinned ? $record->pins()->syncWithoutDetaching([$user->id]) : $record->pins()->detach($user->id);

        return response()->json(['data' => ['pinned' => (bool) $pinned]]);
    }

    /** A new project like this one. What comes along is chosen; dates keep their distance from the start. */
    public function copy(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::PROJECTS_MANAGE);
        $input = $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'customer_account_id' => ['required', 'integer', 'exists:customer_accounts,id'],
            'project_status_id' => ['nullable', 'integer', 'exists:project_statuses,id'],
            'starts_on' => ['required', 'date_format:Y-m-d'],
            'deadline_on' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:starts_on'],
            ...array_fill_keys(['members', 'milestones', 'tasks', 'checklists', 'assignees', 'followers'], ['sometimes', 'boolean']),
        ]);
        $user = $request->user();
        $copy = DB::transaction(function () use ($user, $project, $input): Project {
            $from = Project::query()->findOrFail($project);
            $status = isset($input['project_status_id']) ? ProjectStatus::query()->findOrFail($input['project_status_id']) : null;
            $copy = new Project($from->only(['summary', 'client_visible', 'permit_required', 'scope_of_work', 'billing_type', 'cost_cents', 'rate_cents', 'estimated_hours'])
                + ['name' => $input['name'], 'starts_on' => $input['starts_on'], 'deadline_on' => $input['deadline_on'] ?? null]);
            $copy->customer_account_id = $input['customer_account_id'];
            $copy->created_by = $user->id;
            $copy->moveTo($status, 'planning');
            $copy->save();
            $chosen = fn (string $what): bool => (bool) ($input[$what] ?? false);
            // Someone has to be on the team to have a task on it.
            $people = $chosen('members') || $chosen('assignees') || $chosen('followers') ? $from->members()->whereNull('users.disabled_at')->pluck('users.id')->all() : [];
            $copy->members()->sync($people);
            $days = $from->starts_on === null ? 0 : (int) CarbonImmutable::parse($from->starts_on->toDateString())->diffInDays(CarbonImmutable::parse($input['starts_on']));
            $moved = fn ($day): ?string => $day === null ? null : CarbonImmutable::parse($day->toDateString())->addDays($days)->toDateString();
            $milestones = [];
            if ($chosen('milestones')) {
                foreach (ProjectMilestone::query()->where('project_id', $from->id)->orderBy('id')->get() as $step) {
                    $new = new ProjectMilestone(['name' => $step->name, 'description' => $step->description, 'starts_on' => $moved($step->starts_on), 'due_on' => $moved($step->due_on), 'status' => 'planned', 'client_visible' => $step->client_visible]);
                    $new->project_id = $copy->id;
                    $new->save();
                    $milestones[$step->id] = $new->id;
                }
            }
            if ($chosen('tasks')) {
                foreach (Task::query()->where('project_id', $from->id)->with(['assignees:id', 'followers:id'])->orderBy('id')->get() as $task) {
                    $new = new Task($task->only(['name', 'description', 'priority', 'client_visible', 'billable', 'hourly_rate_cents'])
                        + ['status' => 'not_started', 'starts_on' => $moved($task->starts_on), 'due_on' => $moved($task->due_on), 'project_milestone_id' => $milestones[$task->project_milestone_id] ?? null]);
                    $new->forceFill(['project_id' => $copy->id, 'created_by' => $user->id])->save();
                    $new->assignees()->sync($chosen('assignees') ? $task->assignees->pluck('id')->intersect($people) : []);
                    $new->followers()->sync($chosen('followers') ? $task->followers->pluck('id')->intersect($people)->mapWithKeys(fn (int $id): array => [$id => ['created_at' => now()]])->all() : []);
                    if ($chosen('checklists')) {
                        foreach ($task->checklistItems()->get() as $item) {
                            (new TaskChecklistItem)->forceFill(['task_id' => $new->id, 'body' => $item->body, 'position' => $item->position, 'created_by' => $user->id])->save();
                        }
                    }
                }
            }
            $fields = CustomField::query()->where('record_type', 'project')->pluck('id');
            foreach (CustomFieldValue::query()->whereIn('custom_field_id', $fields)->where('record_id', $from->id)->get() as $value) {
                CustomFieldValue::create(['custom_field_id' => $value->custom_field_id, 'record_id' => $copy->id, 'value' => $value->value, 'updated_by' => $user->id]);
            }
            RecordTag::replace('project', $copy->id, RecordTag::of('project', $from->id));
            ProjectActivity::record($copy->id, $user, 'project.created', "copied this project from {$from->name}");
            self::notifyMembers($people, $user, $copy);

            return $copy;
        });

        return $this->one($request, $copy)->setStatusCode(201);
    }

    /** What the project's page shows on top, and how many records each of its tabs holds. */
    public function overview(Request $request, int $project): JsonResponse
    {
        $user = $this->staff($request);
        $record = Project::query()->forStaff($user)->withProgress()->findOrFail($project);
        $id = $record->id;
        $of = fn (Builder $query): int => $query->where('project_id', $id)->count();
        $sales = $user->hasPermission(Permissions::SALES_VIEW);
        $counts = [
            'tasks' => $record->tasks_count,
            'milestones' => $of(ProjectMilestone::query()),
            'time' => $of(TimeEntry::query()),
            'permits' => $record->permits()->count(),
            'changes' => $of(ProjectChangeOrder::query()->where('status', '!=', 'void')),
            'appointments' => $of(Appointment::query()->visibleTo($user)),
            'tickets' => $of(SupportTicket::query()->visibleTo($user)),
            'notes' => RecordNote::query()->readableBy($user)->where('subject_type', 'project')->where('subject_id', $id)->count(),
            'reminders' => Reminder::query()->where('subject_type', 'project')->where('subject_id', $id)->whereNull('done_at')
                ->where(fn (Builder $mine) => $mine->where('user_id', $user->id)->orWhere('created_by', $user->id))->count(),
        ];
        $money = Project::showsMoney($user) ? ['value_cents' => $record->cost_cents, 'approved_changes_cents' => $this->approved($id)] : null;
        if ($sales) {
            $counts += [
                ...collect(['invoice' => 'invoices', 'estimate' => 'estimates', 'credit_note' => 'credit_notes'])->mapWithKeys(fn (string $tab, string $kind): array => [$tab => $of(SalesDocument::query()->where('kind', $kind))]),
                ...collect(['proposal' => 'proposals', 'contract' => 'contracts'])->mapWithKeys(fn (string $tab, string $kind): array => [$tab => $of(Agreement::query()->where('kind', $kind))]),
                'expenses' => $of(Expense::query()),
            ];
            $invoices = SalesDocument::query()->where('project_id', $id)->where('kind', 'invoice')->where('status', 'published');
            $expenses = Expense::query()->where('project_id', $id);
            $spent = (int) (clone $expenses)->sum('amount_cents');
            $billable = (int) (clone $expenses)->where('billable', true)->sum('amount_cents');
            $open = (int) (clone $expenses)->where('billable', true)->unbilled()->sum('amount_cents');
            $invoiced = (int) (clone $invoices)->sum('total_cents') - (int) SalesDocument::query()->where('project_id', $id)->where('kind', 'credit_note')->where('status', 'published')->sum('total_cents');
            $worth = (int) $record->cost_cents + $money['approved_changes_cents'];
            $money += [
                'invoiced_cents' => $invoiced, 'paid_cents' => (int) (clone $invoices)->sum('paid_cents'),
                'left_cents' => $record->cost_cents === null ? null : max(0, $worth - $invoiced),
                'expenses' => ['total_cents' => $spent, 'billable_cents' => $billable, 'billed_cents' => $billable - $open, 'unbilled_cents' => $open],
                // An estimate: what the job brings in minus what was spent on it so far.
                'margin_cents' => $record->cost_cents === null ? null : $worth - $spent,
            ];
        }
        $time = TimeEntry::query()->where('project_id', $id)->whereNotNull('ended_at');
        $logged = (int) (clone $time)->sum('minutes');
        $billable = (int) (clone $time)->whereHas('task', fn (Builder $task) => $task->where('billable', true))->sum('minutes');
        $open = (int) (clone $time)->whereHas('task', fn (Builder $task) => $task->where('billable', true))->unbilled()->sum('minutes');
        [$start, $end, $today] = [$record->starts_on?->toDateString(), $record->deadline_on?->toDateString(), BusinessDay::date()];

        return response()->json(['data' => [
            'counts' => $counts,
            'money' => $money,
            'progress' => ['percent' => $record->progressPercent(), 'from_tasks' => $record->progress === null, 'tasks' => $record->tasks_count, 'done' => $record->done_tasks_count],
            'days' => $end === null ? null : [
                'left' => (int) CarbonImmutable::parse($today)->diffInDays(CarbonImmutable::parse($end)),
                'total' => $start === null ? null : max(0, (int) CarbonImmutable::parse($start)->diffInDays(CarbonImmutable::parse($end))),
                'late' => $end < $today && ! in_array($record->status, Project::CLOSED, true),
            ],
            'minutes' => ['logged' => $logged, 'billable' => $billable, 'billed' => $billable - $open, 'unbilled' => $open],
            'pinned' => $record->pins()->whereKey($user->id)->exists(),
        ]]);
    }

    /** Milestones and tasks with their dates, for the project's timeline. */
    public function gantt(Request $request, int $project): JsonResponse
    {
        $user = $this->staff($request);
        $record = Project::query()->forStaff($user)->findOrFail($project);

        return response()->json(['data' => [
            'starts_on' => $record->starts_on?->toDateString(), 'deadline_on' => $record->deadline_on?->toDateString(),
            'milestones' => ProjectMilestone::query()->where('project_id', $record->id)->orderByRaw('due_on is null')->orderBy('due_on')->orderBy('id')->get()
                ->map(fn (ProjectMilestone $step): array => ['id' => $step->id, 'name' => $step->name, 'status' => $step->status, 'starts_on' => $step->starts_on?->toDateString(), 'due_on' => $step->due_on?->toDateString()]),
            'tasks' => $record->tasks()->with('assignees:id,name')->orderByRaw('starts_on is null')->orderBy('starts_on')->orderBy('id')->limit(self::TIMELINE_LIMIT)->get()
                ->map(fn (Task $task): array => ['id' => $task->id, 'name' => $task->name, 'status' => $task->status, 'milestone_id' => $task->project_milestone_id,
                    // An older task has no start date, so the day it was added stands in.
                    'starts_on' => $task->starts_on?->toDateString() ?? $task->created_at?->setTimezone(BusinessDay::ZONE)->toDateString(), 'due_on' => $task->due_on?->toDateString(),
                    'assignees' => $task->assignees->map->only(['id', 'name'])->values()]),
        ]]);
    }

    /** What this project could be invoiced for now: what is left of its price, unbilled hours and expenses. */
    public function billables(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $record = Project::query()->forStaff($this->staff($request))->findOrFail($project);
        $entries = $this->openTime($record)->get()->groupBy('task_id');

        return response()->json(['data' => [
            'left_cents' => $record->cost_cents === null ? null : max(0, $record->cost_cents + $this->approved($record->id) - $this->invoiced($record->id)),
            'billing_type' => $record->billing_type,
            'tasks' => $entries->map(fn (Collection $times): array => [
                'id' => $times[0]->task->id, 'name' => $times[0]->task->name, 'minutes' => (int) $times->sum('minutes'), 'rate_cents' => $this->rate($record, $times[0]->task),
            ])->values(),
            'expenses' => $this->openExpenses($record)->get()->map(fn (Expense $expense): array => ['id' => $expense->id, 'title' => $expense->title, 'amount_cents' => $expense->amount_cents, 'spent_on' => $expense->spent_on->toDateString()]),
        ]]);
    }

    /** Makes a draft invoice from the project's price, its unbilled hours or its expenses. */
    public function invoice(Request $request, int $project): JsonResponse
    {
        Gate::authorize(Permissions::SALES_MANAGE);
        $input = $request->validate([
            // An amount of the price, all hours in one line, a line for each task, or a line for each time somebody worked.
            'lines' => ['required', Rule::in(['amount', 'single', 'tasks', 'times', 'none'])],
            'amount_cents' => ['required_if:lines,amount', 'nullable', 'integer', 'between:1,100000000000'],
            'task_ids' => ['sometimes', 'array', 'list', 'max:300'], 'task_ids.*' => ['integer', 'distinct'],
            'expense_ids' => ['sometimes', 'array', 'list', 'max:90'], 'expense_ids.*' => ['integer', 'distinct'],
        ]);
        $user = $this->staff($request);
        $document = DB::transaction(function () use ($user, $project, $input): SalesDocument {
            $record = Project::query()->forStaff($user)->lockForUpdate()->findOrFail($project);
            $items = [];
            if ($input['lines'] === 'amount') {
                $items[] = ['description' => $record->name, 'quantity' => 1, 'unit_cents' => $input['amount_cents']];
            }
            $times = in_array($input['lines'], ['single', 'tasks', 'times'], true) ? $this->openTime($record)->whereIn('task_id', $input['task_ids'] ?? [])->lockForUpdate()->get() : collect();
            if ($times->isNotEmpty()) {
                $items = [...$items, ...$this->hourLines($record, $times, $input['lines'])];
            }
            $expenses = $this->openExpenses($record)->whereKey($input['expense_ids'] ?? [])->lockForUpdate()->get();
            foreach ($expenses as $expense) {
                $items[] = ['description' => $expense->title, 'details' => $expense->spent_on->format('M j, Y'), 'quantity' => 1, 'unit_cents' => $expense->amount_cents];
            }
            if ($items === []) {
                throw ValidationException::withMessages(['lines' => 'Choose the hours or expenses to put on the invoice.']);
            }
            if (count($items) > 100) {
                throw ValidationException::withMessages(['lines' => 'An invoice can have at most 100 lines. Choose one line per task.']);
            }
            $defaults = DocumentNumberSequence::query()->find('invoice');
            $document = new SalesDocument;
            $document->forceFill(LineItems::values(['items' => $items]) + [
                'customer_account_id' => $record->customer_account_id, 'project_id' => $record->id, 'created_by' => $user->id, 'kind' => 'invoice', 'status' => 'draft', 'revision' => 1,
                'title' => Str::limit($record->name, 177), 'notes' => $defaults?->default_notes, 'terms' => $defaults?->default_terms, 'issue_date' => BusinessDay::today(),
            ])->save();
            TimeEntry::query()->whereKey($times->pluck('id'))->update(['billed_document_id' => $document->id]);
            Expense::query()->whereKey($expenses->pluck('id'))->update(['billed_document_id' => $document->id]);
            RecordActivity::document($document, 'created', 'Created this invoice from the project '.$record->name);
            ProjectActivity::record($record->id, $user, 'project.invoiced', 'started an invoice for '.LineItems::money($document->total_cents));

            return $document;
        }, 3);

        return response()->json(['data' => ['id' => $document->id]], 201);
    }

    /**
     * The projects the filters leave of those this person may see.
     *
     * @param  array<string, mixed>  $input
     * @return Builder<Project>
     */
    public static function filtered(User $viewer, array $input): Builder
    {
        $query = Project::query()->select('projects.*')->forStaff($viewer);
        ProjectList::apply($query, $input, $viewer);
        RecordTag::filter($query, $viewer, $input['tag'] ?? null, 'project');

        return $query;
    }

    /** @param  iterable<int>  $people */
    public static function notifyMembers(iterable $people, User $by, Project $project): void
    {
        CrmNotification::send($people, $by, 'project.member', "{$by->name} added you to {$project->name}", $project->customerAccount?->name, "/admin/projects/{$project->id}");
    }

    private function staff(Request $request): User
    {
        abort_unless($request->user()->isStaff(), 403);

        return $request->user();
    }

    private function one(Request $request, Project $record): JsonResponse
    {
        return app(StaffProjectController::class)->show($request, $record->id);
    }

    private function move(Project $project, ProjectStatus $status, User $by): void
    {
        $before = $project->statusName();
        $project->moveTo($status, $status->phase);
        if ($project->isDirty()) {
            $project->save();
            ProjectActivity::record($project->id, $by, 'project.status', "moved the project from {$before} to {$status->name}");
        }
    }

    /** What the history says about a date that changed. */
    private function moved(?CarbonInterface $old, ?CarbonInterface $new, string $which): ?string
    {
        [$from, $to] = [$old?->format('M j, Y'), $new?->format('M j, Y')];

        return match (true) {
            $from === $to => null,
            $to === null => "removed the {$which}",
            $from === null => "set the {$which} to {$to}",
            default => "moved the {$which} from {$from} to {$to}",
        };
    }

    private function approved(int $project): int
    {
        return (int) ProjectChangeOrder::query()->where('project_id', $project)->where('status', 'approved')->sum('amount_cents');
    }

    private function invoiced(int $project): int
    {
        // Drafts count here, so the same money isn't invoiced twice while one waits to be sent.
        return (int) SalesDocument::query()->where('project_id', $project)->where('kind', 'invoice')->where('status', '!=', 'void')->sum('total_cents');
    }

    /** @return Builder<TimeEntry> */
    private function openTime(Project $project): Builder
    {
        return TimeEntry::query()->where('project_id', $project->id)->whereNotNull('ended_at')->where('minutes', '>', 0)
            ->whereHas('task', fn (Builder $task) => $task->where('billable', true))->unbilled()->with(['task', 'user:id,name'])->orderBy('started_at')->orderBy('id');
    }

    /** @return Builder<Expense> */
    private function openExpenses(Project $project): Builder
    {
        return Expense::query()->where('project_id', $project->id)->where('billable', true)->unbilled()->orderBy('spent_on')->orderBy('id');
    }

    /** By the task's hour or the project's, whichever this project goes by, or the other when that one is empty. */
    private function rate(Project $project, Task $task): ?int
    {
        return $project->billing_type === 'task_hours' ? $task->hourly_rate_cents ?? $project->rate_cents : $project->rate_cents ?? $task->hourly_rate_cents;
    }

    /**
     * @param  Collection<int, TimeEntry>  $times
     * @return list<array<string, mixed>>
     */
    private function hourLines(Project $project, Collection $times, string $lines): array
    {
        $hours = fn (Collection $some): float => max(0.01, round($some->sum('minutes') / 60, 2));
        $rate = function (Task $task) use ($project): int {
            return $this->rate($project, $task) ?? throw ValidationException::withMessages(['lines' => 'Set an hourly rate on the project or on its tasks first.']);
        };
        $tasks = $times->groupBy('task_id');
        if ($lines === 'times') {
            return $times->map(fn (TimeEntry $time): array => ['description' => Str::limit($time->task->name, 197), 'unit' => 'hours', 'quantity' => $hours(collect([$time])), 'unit_cents' => $rate($time->task),
                'details' => implode("\n", array_filter([$time->started_at->setTimezone(BusinessDay::ZONE)->format('M j, Y').($time->user ? ', '.$time->user->name : ''), $time->note]))])->values()->all();
        }
        if ($lines === 'tasks') {
            return $tasks->map(fn (Collection $some): array => ['description' => Str::limit($some[0]->task->name, 197), 'unit' => 'hours', 'quantity' => $hours($some), 'unit_cents' => $rate($some[0]->task)])->values()->all();
        }

        // One line can only have one rate, so there is one for each.
        return $times->groupBy(fn (TimeEntry $time): int => $rate($time->task))->map(fn (Collection $some, int $cents): array => [
            'description' => Str::limit($project->name, 197), 'unit' => 'hours', 'quantity' => $hours($some), 'unit_cents' => $cents,
            'details' => Str::limit($some->groupBy('task_id')->map(fn (Collection $of): string => $of[0]->task->name.': '.LineItems::quantity(['quantity' => $hours($of), 'unit' => 'hours']))->implode("\n"), 4900),
        ])->values()->all();
    }
}
