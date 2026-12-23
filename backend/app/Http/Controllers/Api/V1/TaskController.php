<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\CrmNotification;
use App\Models\Expense;
use App\Models\Lead;
use App\Models\Project;
use App\Models\ProjectActivity;
use App\Models\ProjectMilestone;
use App\Models\RecordTag;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\TaskComment;
use App\Models\TimeEntry;
use App\Models\User;
use App\Support\BusinessDay;
use App\Support\Permissions;
use App\Support\RecordSubject;
use App\Support\TaskList;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TaskController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(TaskList::rules() + ['page' => ['sometimes', 'integer', 'min:1'], 'per_page' => ['sometimes', 'integer', 'between:1,500']]);
        $query = $this->forStaff($request->user())->with(self::RELATIONS)->withCount(self::counts());
        TaskList::apply($query, $input, $request->user());
        TaskList::sort($query, $input);

        $page = $query->paginate($input['per_page'] ?? 24);
        $tags = RecordTag::namesFor('task', $page->getCollection()->pluck('id')->all());
        $page->getCollection()->each(fn (Task $row) => self::dress($row, $request->user())->setAttribute('tag_names', $tags[$row->id] ?? []));

        return response()->json($page);
    }

    public function show(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        $record = $this->forStaff($request->user())->findOrFail($task);
        $viewer = $request->user();
        $time = $record->timeEntries()->with(['task:id,name', 'project:id,name', 'user:id,name'])->latest('started_at')->get();
        $timer = new TimeEntryController;

        return response()->json(['data' => self::dress($record->load(self::RELATIONS)->loadCount(self::counts()), $viewer)->toArray() + [
            'checklist' => $record->checklistItems()->with(['completer:id,name', 'assignee:id,name'])->get()->map(fn (TaskChecklistItem $item): array => TaskWorkController::presentItem($item)),
            'comments' => $record->comments()->with('author:id,name')->latest()->latest('id')->limit(200)->get()->reverse()->values()->map(fn (TaskComment $comment): array => TaskWorkController::presentComment($comment, $viewer)),
            'time' => [
                'total_minutes' => (int) $time->sum(fn (TimeEntry $entry): int => $timer->present($entry, $viewer)['minutes']),
                'entries' => $time->take(30)->map(fn (TimeEntry $entry): array => $timer->present($entry, $viewer) + ['user' => $entry->user?->name])->values(),
            ],
        ]]);
    }

    /**
     * Project tasks need the projects grant. Any staff member can add a standalone to-do;
     * it is visible to them, its assignees and project managers.
     */
    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $this->validateTask($request, creating: true);
        $projectId = $input['project_id'] ?? null;
        if ($projectId !== null) {
            Gate::authorize(Permissions::PROJECTS_MANAGE);
        }
        $this->ensureLinksCanBeOpened($request->user(), $input);
        $task = DB::transaction(function () use ($request, $input, $projectId): Task {
            $project = $projectId === null ? null : Project::query()->lockForUpdate()->findOrFail($projectId);
            $this->validateAssignees($project, $input['assignee_ids'] ?? []);
            $this->validateAssignees($project, $input['follower_ids'] ?? [], 'follower_ids');
            $this->validateMilestone($project, $input['project_milestone_id'] ?? null);
            $task = new Task(Arr::except($input, ['project_id', 'assignee_ids', 'follower_ids', 'checklist', ...self::LINKS, ...self::REPEAT_FIELDS]));
            self::applyRepeat($task, $input);
            $task->forceFill([
                'project_id' => $project?->id,
                'created_by' => $request->user()->id,
                'agreement_id' => $input['agreement_id'] ?? null,
                'sales_document_id' => $input['sales_document_id'] ?? null,
                'support_ticket_id' => $input['support_ticket_id'] ?? null,
                'expense_id' => $input['expense_id'] ?? null,
                // A standalone task can be about a customer or a lead; a project task takes them from its project.
                'customer_account_id' => $project === null ? ($input['customer_account_id'] ?? null) : null,
                'lead_id' => $project === null ? ($input['lead_id'] ?? null) : null,
                'client_visible' => $project !== null && $input['client_visible'],
            ])->save();
            $task->assignees()->sync($input['assignee_ids'] ?? []);
            $task->followers()->sync(collect($input['follower_ids'] ?? [])->mapWithKeys(fn (int $id): array => [$id => ['created_at' => now()]])->all());
            foreach (array_values($input['checklist'] ?? []) as $position => $body) {
                (new TaskChecklistItem)->forceFill(['task_id' => $task->id, 'body' => $body, 'position' => $position + 1, 'created_by' => $request->user()->id])->save();
            }
            ProjectActivity::record($project?->id, $request->user(), 'task.created', "added task {$task->name}", $task->id);
            self::notifyAssigned($input['assignee_ids'] ?? [], $request->user(), $task, $project?->name ?? 'Standalone task');

            return $task;
        });

        return $this->response($task, 201);
    }

    public function update(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $this->validateTask($request, creating: false);
        $record = DB::transaction(function () use ($request, $task, $input): Task {
            $record = $this->forStaff($request->user())->findOrFail($task);
            $this->ensureLinksCanBeOpened($request->user(), $input, $record);
            // Project tasks need the projects grant; the creator of a standalone task may edit it too.
            abort_unless(self::canEdit($record, $request->user()), 403);
            $project = $record->project_id === null ? null : Project::query()->lockForUpdate()->findOrFail($record->project_id);
            $record = Task::query()->lockForUpdate()->findOrFail($task);
            $this->validateAssignees($project, $input['assignee_ids'] ?? []);
            $this->validateAssignees($project, $input['follower_ids'] ?? [], 'follower_ids');
            $this->validateMilestone($project, $input['project_milestone_id'] ?? null);
            $before = $record->status;
            $values = Arr::except($input, ['assignee_ids', 'follower_ids', ...self::LINKS, ...self::REPEAT_FIELDS]);
            if (array_key_exists('repeat_every', $input)) {
                self::applyRepeat($record, $input + ['due_on' => $values['due_on'] ?? null]);
            }
            if ($project === null) {
                $values['client_visible'] = false;
            }
            // On a project the customer comes from the project.
            foreach ($project === null ? self::LINKS : array_diff(self::LINKS, ['customer_account_id', 'lead_id']) as $link) {
                if (array_key_exists($link, $input)) {
                    $record->forceFill([$link => $input[$link]]);
                }
            }
            $record->update($values);
            $changes = $record->assignees()->sync($input['assignee_ids'] ?? []);
            self::notifyAssigned($changes['attached'], $request->user(), $record, $project?->name ?? 'Standalone task');
            if (array_key_exists('follower_ids', $input)) {
                $record->followers()->sync(collect($input['follower_ids'])->mapWithKeys(fn (int $id): array => [$id => ['created_at' => now()]])->all());
            }
            if ($before !== $record->status) {
                self::notifyStatus($record, $request->user(), $before);
            }
            ProjectActivity::record($record->project_id, $request->user(), 'task.updated', $before !== $record->status
                ? "moved {$record->name} from ".self::statusLabel($before).' to '.self::statusLabel($record->status)
                : "updated {$record->name}", $record->id);

            return $record;
        });

        return $this->response($record);
    }

    public function updateStatus(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(['status' => ['required', Rule::in(Task::STATUSES)]]);
        $record = DB::transaction(function () use ($request, $task, $input): Task {
            $record = $this->forStaff($request->user())->findOrFail($task);
            if ($record->project_id !== null) {
                Project::query()->lockForUpdate()->findOrFail($record->project_id);
            }
            $record = $this->forStaff($request->user())->lockForUpdate()->findOrFail($task);
            Gate::authorize('updateStatus', $record);
            $before = $record->status;
            $record->update($input);
            if ($before !== $record->status) {
                ProjectActivity::record($record->project_id, $request->user(), 'task.status', "moved {$record->name} from ".self::statusLabel($before).' to '.self::statusLabel($record->status), $record->id);
                self::notifyStatus($record, $request->user(), $before);
            }

            return $record;
        });

        return $this->response($record);
    }

    public function destroy(Request $request, int $task): Response
    {
        abort_unless($request->user()->isStaff(), 403);
        $request->validate(['confirmation' => ['required', 'string', Rule::in(['DELETE'])]]);
        DB::transaction(function () use ($request, $task): void {
            $record = $this->forStaff($request->user())->lockForUpdate()->findOrFail($task);
            abort_unless(self::canEdit($record, $request->user()), 403);
            $record->moveToTrash($request->user());
            ProjectActivity::record($record->project_id, $request->user(), 'task.trashed', "moved {$record->name} to Trash");
        });

        return response()->noContent();
    }

    /** @param  array<int>  $userIds */
    public static function notifyAssigned(array $userIds, User $actor, Task $task, string $projectName): void
    {
        CrmNotification::send($userIds, $actor, 'task.assigned', "{$actor->name} assigned you {$task->name}", $projectName, "/admin/tasks/{$task->id}");
    }

    /** Assignees and followers hear about a status change, except whoever made it. */
    public static function notifyStatus(Task $task, User $actor, string $before): void
    {
        CrmNotification::send($task->watcherIds(), $actor, 'task.status',
            "{$actor->name} moved {$task->name} to ".self::statusLabel($task->status), 'From '.self::statusLabel($before), "/admin/tasks/{$task->id}");
    }

    /** Anyone who can see a task can follow it to hear about comments and status changes. */
    public function follow(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = $this->forStaff($request->user())->findOrFail($task);
        $record->followers()->syncWithoutDetaching([$request->user()->id => ['created_at' => now()]]);

        return $this->response($record);
    }

    public function unfollow(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $record = $this->forStaff($request->user())->findOrFail($task);
        $record->followers()->detach($request->user()->id);

        // Unfollowing a standalone to-do can take away access to it; the page then leaves it.
        return response()->json(['data' => ['id' => $record->id, 'following' => false]]);
    }

    public static function statusLabel(string $status): string
    {
        return Task::STATUS_LABELS[$status] ?? $status;
    }

    private const REPEAT_FIELDS = ['repeat_every', 'repeat_unit', 'repeat_cycles'];

    /**
     * Sets or clears the schedule. The first copy is due one cycle after the task's due date
     * (or after today when it has none). Changing the rule restarts the count.
     *
     * @param  array<string, mixed>  $input
     */
    private static function applyRepeat(Task $task, array $input): void
    {
        $every = $input['repeat_every'] ?? null;
        if ($every === null) {
            $task->forceFill(['repeat_every' => null, 'repeat_unit' => null, 'repeat_cycles' => null, 'next_repeat_on' => null]);

            return;
        }
        $changed = (int) $task->repeat_every !== (int) $every || $task->repeat_unit !== $input['repeat_unit']
            || ($input['due_on'] ?? null) !== $task->due_on?->toDateString() || $task->next_repeat_on === null;
        $task->forceFill(['repeat_every' => (int) $every, 'repeat_unit' => $input['repeat_unit'], 'repeat_cycles' => $input['repeat_cycles'] ?? null]);
        if ($changed) {
            $from = isset($input['due_on']) ? CarbonImmutable::parse($input['due_on']) : BusinessDay::today();
            $task->forceFill(['repeat_count' => 0, 'next_repeat_on' => $task->repeatAfter($from)->toDateString()]);
        } elseif ($task->repeat_cycles !== null && $task->repeat_count >= $task->repeat_cycles) {
            $task->forceFill(['next_repeat_on' => null]);
        }
    }

    /** What a task can be about besides its project. */
    private const LINKS = ['customer_account_id', 'lead_id', 'agreement_id', 'sales_document_id', 'support_ticket_id', 'expense_id'];

    public const RELATIONS = ['assignees:id,name', 'followers:id,name', 'project:id,name', 'customerAccount:id,name', 'lead:id,name', 'creator:id,name', 'milestone:id,name',
        'agreement:id,kind,title', 'salesDocument:id,kind,number,title', 'supportTicket:id,subject', 'expense:id,title'];

    /** @return array<int|string, mixed> */
    public static function counts(): array
    {
        return ['comments', 'files', 'checklistItems', 'checklistItems as checklist_done_count' => fn (Builder $done) => $done->whereNotNull('done_at')];
    }

    /** Adds what this person may do with the task and what it is about. What an hour is billed at isn't for everybody on the crew. */
    public static function dress(Task $task, User $viewer): Task
    {
        $task->setAttribute('can_edit', self::canEdit($task, $viewer));
        $task->setAttribute('can_move', $task->can_edit || $task->assignees->contains('id', $viewer->id));
        $task->setAttribute('about', self::about($task, $viewer));
        $task->makeHidden(['agreement', 'salesDocument', 'supportTicket', 'expense']);

        return Project::showsMoney($viewer) ? $task : $task->makeHidden('hourly_rate_cents');
    }

    /** Project tasks need the projects grant; whoever made a standalone task may edit it too. */
    public static function canEdit(Task $task, User $user): bool
    {
        return $user->hasPermission(Permissions::PROJECTS_MANAGE) || ($task->project_id === null && $task->created_by === $user->id);
    }

    /** The record under the task's name. One this person can't open isn't named. @return array{kind: string, id: int, name: string}|null */
    private static function about(Task $task, User $viewer): ?array
    {
        $sales = $viewer->hasPermission(Permissions::SALES_VIEW);

        return match (true) {
            $task->agreement !== null && $sales => ['kind' => $task->agreement->kind, 'id' => $task->agreement->id, 'name' => $task->agreement->title],
            $task->salesDocument !== null && $sales => ['kind' => $task->salesDocument->kind, 'id' => $task->salesDocument->id, 'name' => $task->salesDocument->number()],
            $task->supportTicket !== null && $viewer->hasPermission(Permissions::SUPPORT_MANAGE) => ['kind' => 'ticket', 'id' => $task->supportTicket->id, 'name' => $task->supportTicket->subject],
            $task->expense !== null && $sales => ['kind' => 'expense', 'id' => $task->expense->id, 'name' => $task->expense->title],
            $task->project !== null => ['kind' => 'project', 'id' => $task->project->id, 'name' => $task->project->name],
            $task->lead !== null => ['kind' => 'lead', 'id' => $task->lead->id, 'name' => $task->lead->name],
            $task->customerAccount !== null => ['kind' => 'customer', 'id' => $task->customerAccount->id, 'name' => $task->customerAccount->name],
            default => null,
        };
    }

    /**
     * Whoever ties a task to a record must be able to open that record. One that is already on the task may stay.
     *
     * @param  array<string, mixed>  $input
     */
    private function ensureLinksCanBeOpened(User $user, array $input, ?Task $task = null): void
    {
        foreach (self::LINKS as $link) {
            $id = $input[$link] ?? null;
            if ($id === null || ($task !== null && (int) $task->getAttribute($link) === (int) $id)) {
                continue;
            }
            match ($link) {
                'agreement_id' => RecordSubject::resolve($user, 'agreement', (int) $id),
                'sales_document_id' => RecordSubject::resolve($user, 'sales_document', (int) $id),
                'support_ticket_id' => SupportTicket::query()->visibleTo($user)->findOrFail($id),
                'expense_id' => $user->hasPermission(Permissions::SALES_VIEW) ? Expense::query()->findOrFail($id) : abort(404),
                'lead_id' => Lead::query()->visibleTo($user)->findOrFail($id),
                'customer_account_id' => null,
            };
        }
    }

    private function forStaff(User $user): Builder
    {
        return Task::query()->visibleToStaff($user);
    }

    private function response(Task $task, int $status = 200): JsonResponse
    {
        return response()->json(['data' => self::dress($task->load(self::RELATIONS), request()->user())], $status);
    }

    private function validateTask(Request $request, bool $creating): array
    {
        return $request->validate([
            'project_id' => $creating ? ['nullable', 'integer', 'min:1'] : ['prohibited'],
            'customer_account_id' => ['nullable', 'integer', 'exists:customer_accounts,id'],
            'lead_id' => ['nullable', 'integer', 'exists:leads,id'],
            'agreement_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'sales_document_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'support_ticket_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'expense_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            // Every staff member sees it, whoever is on it.
            'is_public' => ['sometimes', 'boolean'],
            // Saved checklist items picked on the new-task form.
            'checklist' => $creating ? ['sometimes', 'array', 'list', 'max:100'] : ['prohibited'],
            'checklist.*' => ['string', 'max:200'],
            'name' => ['required', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:5000'],
            'status' => ['required', Rule::in(Task::STATUSES)],
            'priority' => ['sometimes', Rule::in(Task::PRIORITIES)],
            'starts_on' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'due_on' => ['nullable', 'date_format:Y-m-d', ...($request->filled('starts_on') ? ['after_or_equal:starts_on'] : [])],
            'project_milestone_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'billable' => ['sometimes', 'boolean'],
            'hourly_rate_cents' => ['sometimes', 'nullable', 'integer', 'between:0,100000000'],
            'client_visible' => ['required', 'boolean'],
            'assignee_ids' => ['sometimes', 'array', 'list', 'max:50'],
            'assignee_ids.*' => ['integer', 'min:1', 'distinct'],
            // Repeat every N days, weeks, months or years; leave repeat_every empty for a one-off task.
            'repeat_every' => ['nullable', 'integer', 'between:1,365'],
            'repeat_unit' => ['nullable', 'required_with:repeat_every', Rule::in(Task::REPEAT_UNITS)],
            'repeat_cycles' => ['nullable', 'integer', 'between:1,500'],
            'follower_ids' => ['sometimes', 'array', 'list', 'max:50'],
            'follower_ids.*' => ['integer', 'min:1', 'distinct'],
        ]);
    }

    private function validateMilestone(?Project $project, ?int $milestone): void
    {
        if ($milestone !== null && ! ProjectMilestone::query()->whereKey($milestone)->where('project_id', $project->id ?? 0)->exists()) {
            throw ValidationException::withMessages(['project_milestone_id' => 'Choose a milestone of this project.']);
        }
    }

    private function validateAssignees(?Project $project, array $ids, string $field = 'assignee_ids'): void
    {
        if ($ids === []) {
            return;
        }
        if ($project === null) {
            if (User::query()->whereIn('id', $ids)->whereIn('role', [UserRole::Admin, UserRole::Staff])->whereNull('disabled_at')->count() !== count($ids)) {
                throw ValidationException::withMessages([$field => $field === 'assignee_ids' ? 'Assign the task to active staff members.' : 'Followers must be active staff members.']);
            }

            return;
        }
        if ($project->members()->whereIn('users.id', $ids)->count() !== count($ids)) {
            throw ValidationException::withMessages([$field => $field === 'assignee_ids' ? 'Every task assignee must belong to the project team.' : 'Every follower must belong to the project team.']);
        }
    }
}
