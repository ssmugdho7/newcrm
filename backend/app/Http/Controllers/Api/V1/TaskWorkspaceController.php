<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\ProjectActivity;
use App\Models\ProjectMilestone;
use App\Models\RecordTag;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\User;
use App\Support\Assignees;
use App\Support\BusinessDay;
use App\Support\CsvFile;
use App\Support\Permissions;
use App\Support\TaskList;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * The Tasks page around the tasks themselves, as in the legacy CRM: counters, the CSV file, changing many at once, copying one,
 * and the overview per person and month.
 */
class TaskWorkspaceController extends Controller
{
    private const EXPORT_LIMIT = 5000;

    private const OVERVIEW_LIMIT = 1000;

    public function summary(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $count = fn (Builder $tasks) => $tasks->toBase()->selectRaw('status, count(*) as tasks')->groupBy('status')->pluck('tasks', 'status');
        $all = $count(Task::query()->visibleToStaff($user));
        $mine = $count(Task::query()->visibleToStaff($user)->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($user->id)));

        return response()->json(['data' => [
            'total' => (int) $all->sum(),
            'statuses' => collect(Task::STATUSES)->map(fn (string $status): array => ['key' => $status, 'count' => (int) ($all[$status] ?? 0), 'mine' => (int) ($mine[$status] ?? 0)]),
            'states' => collect(TaskList::STATES)->mapWithKeys(function (string $state) use ($user): array {
                $query = Task::query()->visibleToStaff($user);
                TaskList::state($query, $state, $user);

                return [$state => $query->count()];
            }),
        ]]);
    }

    /** The list as a CSV file for Excel or Google Sheets, with the filters that are on. */
    public function export(Request $request): Response
    {
        $user = $this->staff($request);
        $input = $request->validate(TaskList::rules() + ['ids' => ['sometimes', 'array', 'list', 'max:500'], 'ids.*' => ['integer']]);
        $query = Task::query()->visibleToStaff($user)->with(TaskController::RELATIONS)->withSum('timeEntries as minutes', 'minutes');
        TaskList::apply($query, $input, $user);
        if (isset($input['ids'])) {
            $query->whereKey($input['ids']);
        }
        TaskList::sort($query, $input);
        $rows = $query->limit(self::EXPORT_LIMIT)->get();
        $tags = RecordTag::namesFor('task', $rows->pluck('id')->all());
        $lines = [['#', 'Name', 'Related to', 'Status', 'Start date', 'Due date', 'Assigned to', 'Followers', 'Tags', 'Priority', 'Milestone', 'Billable', 'Logged hours', 'Finished', 'Created by', 'Description']];
        foreach ($rows as $row) {
            $about = TaskController::dress($row, $user)->about;
            $lines[] = [$row->id, $row->name, $about['name'] ?? null, TaskController::statusLabel($row->status), $row->starts_on?->toDateString(), $row->due_on?->toDateString(), $row->assignees->pluck('name')->implode(', '),
                $row->followers->pluck('name')->implode(', '), implode(', ', $tags[$row->id] ?? []), ucfirst($row->priority), $row->milestone?->name, $row->billable ? 'Yes' : 'No',
                $row->minutes ? number_format($row->minutes / 60, 2, '.', '') : null, $row->completed_at?->setTimezone(BusinessDay::ZONE)->toDateString(), $row->creator?->name, $row->description];
        }

        return CsvFile::download('tasks', $lines);
    }

    /** Changes many tasks at once. One this person may not change that way stays as it is and is counted. */
    public function bulk(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'ids' => ['required', 'array', 'list', 'max:500'],
            'ids.*' => ['integer', 'distinct'],
            'delete' => ['sometimes', 'boolean'],
            'confirmation' => ['required_if_accepted:delete', Rule::in(['DELETE'])],
            'status' => ['sometimes', 'required', Rule::in(Task::STATUSES)],
            'priority' => ['sometimes', 'required', Rule::in(Task::PRIORITIES)],
            'due_on' => ['sometimes', 'required', 'date_format:Y-m-d'],
            'billable' => ['sometimes', 'boolean'],
            'project_milestone_id' => ['sometimes', 'required', 'integer', 'min:1'],
            // Added to the ones the task has.
            'tags' => ['sometimes', 'array', 'list', 'max:20'],
            'tags.*' => ['string', 'max:40'],
            // Added to whoever is on it. On a project only its own team can be.
            ...Assignees::rules(),
        ]);
        if (array_diff(array_keys($input), ['ids', 'confirmation']) === []) {
            throw ValidationException::withMessages(['ids' => 'Choose what to change.']);
        }
        $ids = Task::query()->visibleToStaff($user)->whereKey($input['ids'])->orderBy('id')->pluck('id');
        $changed = $ids->filter(fn (int $id): bool => DB::transaction(function () use ($id, $input, $user): bool {
            $task = Task::query()->with('assignees:id,name')->lockForUpdate()->findOrFail($id);
            $edit = TaskController::canEdit($task, $user);
            if ($input['delete'] ?? false) {
                if ($edit) {
                    $task->moveToTrash($user);
                    ProjectActivity::record($task->project_id, $user, 'task.trashed', "moved {$task->name} to Trash");
                }

                return $edit;
            }

            return $this->change($task, $input, $user, $edit);
        }))->count();

        return response()->json(['data' => ['changed' => $changed, 'kept' => $ids->count() - $changed]]);
    }

    /** @param array<string, mixed> $input */
    private function change(Task $task, array $input, User $user, bool $edit): bool
    {
        // Whoever is on a task moves it along. The rest is for those who may edit it.
        $rest = array_diff(array_keys($input), ['ids', 'status', 'delete', 'confirmation']) !== [];
        if (! $edit && ($rest || ! $task->assignees->contains('id', $user->id))) {
            return false;
        }
        $values = array_intersect_key($input, array_flip(['status', 'priority', 'due_on', 'billable', 'project_milestone_id']));
        $team = $task->project_id === null ? null : DB::table('project_members')->where('project_id', $task->project_id)->pluck('user_id')->all();
        $people = array_map(intval(...), $input['assignee_ids'] ?? []);
        if ((isset($values['project_milestone_id']) && ! ProjectMilestone::query()->whereKey($values['project_milestone_id'])->where('project_id', $task->project_id ?? 0)->exists())
            || (isset($values['due_on']) && $task->starts_on !== null && $values['due_on'] < $task->starts_on->toDateString())
            || ($team !== null && array_diff($people, $team) !== [])) {
            return false;
        }
        $before = $task->status;
        $task->update($values);
        if ($before !== $task->status) {
            ProjectActivity::record($task->project_id, $user, 'task.status', "moved {$task->name} from ".TaskController::statusLabel($before).' to '.TaskController::statusLabel($task->status), $task->id);
            TaskController::notifyStatus($task, $user, $before);
        }
        if ($people !== []) {
            $added = $task->assignees()->syncWithoutDetaching($people)['attached'];
            TaskController::notifyAssigned($added, $user, $task, $task->project?->name ?? 'Standalone task');
        }
        if (! empty($input['tags'])) {
            RecordTag::replace('task', $task->id, array_slice(RecordTag::clean([...RecordTag::of('task', $task->id), ...$input['tags']]), 0, RecordTag::MAX));
        }

        return true;
    }

    /** Another task like this one, with the parts that were asked for. */
    public function copy(Request $request, int $task): JsonResponse
    {
        $user = $this->staff($request);
        $source = Task::query()->visibleToStaff($user)->findOrFail($task);
        // The same right as adding a task there: anybody a to-do of their own, managers one on a project.
        abort_unless($source->project_id === null || $user->hasPermission(Permissions::PROJECTS_MANAGE), 403);
        $input = $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'status' => ['required', Rule::in(Task::STATUSES)],
            'starts_on' => ['nullable', 'date_format:Y-m-d'],
            'due_on' => ['nullable', 'date_format:Y-m-d', ...($request->filled('starts_on') ? ['after_or_equal:starts_on'] : [])],
            'assignees' => ['sometimes', 'boolean'], 'followers' => ['sometimes', 'boolean'], 'checklist' => ['sometimes', 'boolean'], 'tags' => ['sometimes', 'boolean'],
        ]);
        $copy = DB::transaction(function () use ($source, $input, $user): Task {
            $copy = new Task;
            $copy->forceFill($source->only(['project_id', 'customer_account_id', 'lead_id', 'agreement_id', 'sales_document_id', 'support_ticket_id', 'expense_id', 'description', 'priority',
                'project_milestone_id', 'billable', 'hourly_rate_cents', 'client_visible', 'is_public'])
                + ['name' => $input['name'], 'status' => $input['status'], 'starts_on' => $input['starts_on'] ?? null, 'due_on' => $input['due_on'] ?? null, 'created_by' => $user->id])->save();
            $people = ($input['assignees'] ?? false) ? $source->assignees()->whereNull('disabled_at')->pluck('users.id')->all() : [];
            $copy->assignees()->sync($people);
            if ($input['followers'] ?? false) {
                $copy->followers()->sync($source->followers()->whereNull('disabled_at')->pluck('users.id')->mapWithKeys(fn (int $id): array => [$id => ['created_at' => now()]])->all());
            }
            foreach (($input['checklist'] ?? false) ? $source->checklistItems()->get() : [] as $item) {
                (new TaskChecklistItem)->forceFill(['task_id' => $copy->id, 'body' => $item->body, 'position' => $item->position, 'assigned_to' => $item->assigned_to, 'created_by' => $user->id])->save();
            }
            if ($input['tags'] ?? false) {
                RecordTag::replace('task', $copy->id, RecordTag::of('task', $source->id));
            }
            foreach (CustomFieldValue::query()->whereIn('custom_field_id', CustomField::query()->where('record_type', 'task')->where('sensitive', false)->select('id'))->where('record_id', $source->id)->get() as $value) {
                CustomFieldValue::query()->create(['custom_field_id' => $value->custom_field_id, 'record_id' => $copy->id, 'value' => $value->value, 'updated_by' => $user->id]);
            }
            ProjectActivity::record($copy->project_id, $user, 'task.created', "added task {$copy->name}", $copy->id);
            TaskController::notifyAssigned($people, $user, $copy, $copy->project?->name ?? 'Standalone task');

            return $copy;
        });

        return response()->json(['data' => TaskController::dress($copy->load(TaskController::RELATIONS), $user)], 201);
    }

    /** What was on somebody's plate in a month: tasks started, due or finished then, with the work put into each. */
    public function overview(Request $request): JsonResponse
    {
        $user = $this->staff($request);
        $input = $request->validate([
            'month' => ['required', 'date_format:Y-m'],
            'member' => ['nullable', 'integer', 'min:1'],
            'project_id' => ['nullable', 'integer', 'min:1'],
            'status' => ['nullable', Rule::in(Task::STATUSES)],
        ]);
        // Everybody sees their own month. The team's is for those who manage projects.
        $member = $user->hasPermission(Permissions::PROJECTS_MANAGE) ? $input['member'] ?? null : $user->id;
        $first = CarbonImmutable::parse($input['month'].'-01');
        [$from, $to] = [$first->toDateString(), $first->endOfMonth()->toDateString()];
        $query = Task::query()->visibleToStaff($user)->with(['assignees:id,name', 'project:id,name'])->withCount(TaskController::counts())->withSum('timeEntries as minutes', 'minutes')
            ->where(fn (Builder $any) => $any->where(fn (Builder $start) => $start->whereDate('starts_on', '>=', $from)->whereDate('starts_on', '<=', $to))
                ->orWhere(fn (Builder $due) => $due->whereDate('due_on', '>=', $from)->whereDate('due_on', '<=', $to))
                ->orWhere(fn (Builder $end) => $end->where('completed_at', '>=', BusinessDay::startOf($from))->where('completed_at', '<', BusinessDay::startOf($to)->addDay())));
        if ($member !== null) {
            $query->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($member));
        }
        foreach (['project_id', 'status'] as $name) {
            if (filled($input[$name] ?? null)) {
                $query->where("tasks.{$name}", $input[$name]);
            }
        }
        $total = $query->count();
        $rows = $query->orderByRaw('due_on is null')->orderBy('due_on')->orderBy('id')->limit(self::OVERVIEW_LIMIT)->get();

        return response()->json(['data' => $rows->map(function (Task $task): array {
            $finished = $task->completed_at?->setTimezone(BusinessDay::ZONE)->toDateString();

            return [
                'id' => $task->id, 'name' => $task->name, 'project' => $task->project?->only(['id', 'name']), 'status' => $task->status, 'priority' => $task->priority,
                'starts_on' => $task->starts_on?->toDateString(), 'due_on' => $task->due_on?->toDateString(), 'finished_on' => $finished,
                // Unknown without a due date, or for one finished before this was kept.
                'on_time' => $task->due_on === null || ($task->status === 'completed' && $finished === null) ? null : ($finished ?? BusinessDay::date()) <= $task->due_on->toDateString(),
                'files' => $task->files_count, 'comments' => $task->comments_count, 'checklist' => $task->checklist_items_count, 'checklist_done' => $task->checklist_done_count,
                'minutes' => (int) $task->minutes, 'assignees' => $task->assignees->map(fn (User $person): array => $person->only(['id', 'name'])),
            ];
        }), 'meta' => ['total' => $total, 'member' => $member]]);
    }

    private function staff(Request $request): User
    {
        abort_unless($request->user()->isStaff(), 403);

        return $request->user();
    }
}
