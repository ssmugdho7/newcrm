<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Models\ChecklistTemplate;
use App\Models\CrmNotification;
use App\Models\ProjectActivity;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\TaskComment;
use App\Models\User;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Checklists and comments on tasks. Anyone who can see the task (its project
 * team, or staff who manage projects) can use them; removing someone else's
 * item or comment needs the projects grant.
 */
class TaskWorkController extends Controller
{
    public function addChecklistItem(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(['body' => ['required', 'string', 'max:200'], 'assigned_to' => ['nullable', 'integer']]);
        $record = $this->visibleTask($request->user(), $task);
        abort_if($record->checklistItems()->count() >= 100, 422, 'A task can have up to 100 checklist items.');
        $item = new TaskChecklistItem;
        $item->forceFill([
            'task_id' => $record->id,
            'body' => trim($input['body']),
            'position' => (int) $record->checklistItems()->max('position') + 1,
            'assigned_to' => $this->person($input['assigned_to'] ?? null),
            'created_by' => $request->user()->id,
        ])->save();
        $this->tell($record, $item, $request->user());

        return response()->json(['data' => $this->presentItem($item->load('assignee:id,name'))], 201);
    }

    public function updateChecklistItem(Request $request, int $item): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'done' => ['sometimes', 'boolean'],
            'body' => ['sometimes', 'required', 'string', 'max:200'],
            'assigned_to' => ['sometimes', 'nullable', 'integer'],
        ]);
        $record = DB::transaction(function () use ($request, $item, $input): TaskChecklistItem {
            $record = TaskChecklistItem::query()->lockForUpdate()->findOrFail($item);
            $task = $this->visibleTask($request->user(), $record->task_id);
            if (isset($input['body'])) {
                $record->body = trim($input['body']);
            }
            if (array_key_exists('done', $input) && (bool) $input['done'] !== ($record->done_at !== null)) {
                $record->forceFill($input['done'] ? ['done_at' => now(), 'done_by' => $request->user()->id] : ['done_at' => null, 'done_by' => null]);
                if ($input['done']) {
                    ProjectActivity::record($task->project_id, $request->user(), 'checklist.done', "checked off “{$record->body}” on {$task->name}", $task->id);
                }
            }
            if (array_key_exists('assigned_to', $input)) {
                $record->assigned_to = $this->person($input['assigned_to'], $record->assigned_to);
                $moved = $record->isDirty('assigned_to');
            }
            $record->save();
            if ($moved ?? false) {
                $this->tell($task, $record, $request->user());
            }

            return $record;
        });

        return response()->json(['data' => $this->presentItem($record->load(['completer:id,name', 'assignee:id,name']))]);
    }

    /** One checklist item can be somebody's own. They hear about it, and must be active staff. */
    private function person(mixed $id, ?int $current = null): ?int
    {
        if ($id === null || (int) $id === $current) {
            return $id === null ? null : $current;
        }
        if (! User::query()->whereKey($id)->whereIn('role', [UserRole::Admin, UserRole::Staff])->whereNull('disabled_at')->exists()) {
            throw ValidationException::withMessages(['assigned_to' => 'Choose an active staff member.']);
        }

        return (int) $id;
    }

    private function tell(Task $task, TaskChecklistItem $item, User $by): void
    {
        if ($item->assigned_to !== null) {
            CrmNotification::send([$item->assigned_to], $by, 'task.assigned', "{$by->name} assigned you a checklist item on {$task->name}", $item->body, "/admin/tasks/{$task->id}");
        }
    }

    /** Checklist items the team uses again and again. */
    public function templates(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);

        return response()->json(['data' => ChecklistTemplate::query()->orderBy('body')->limit(300)->get(['id', 'body', 'created_by'])
            ->map(fn (ChecklistTemplate $row): array => ['id' => $row->id, 'body' => $row->body, 'can_delete' => $row->created_by === $request->user()->id || $request->user()->hasPermission(Permissions::PROJECTS_MANAGE)])]);
    }

    public function addTemplate(Request $request): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $body = trim($request->validate(['body' => ['required', 'string', 'max:200']])['body']);
        $row = ChecklistTemplate::query()->firstOrCreate(['body' => $body], ['created_by' => $request->user()->id]);

        return response()->json(['data' => $row->only(['id', 'body'])], 201);
    }

    public function deleteTemplate(Request $request, int $template): Response
    {
        abort_unless($request->user()->isStaff(), 403);
        $row = ChecklistTemplate::query()->findOrFail($template);
        abort_unless($row->created_by === $request->user()->id || $request->user()->hasPermission(Permissions::PROJECTS_MANAGE), 403);
        $row->delete();

        return response()->noContent();
    }

    public function deleteChecklistItem(Request $request, int $item): Response
    {
        $record = TaskChecklistItem::findOrFail($item);
        $this->visibleTask($request->user(), $record->task_id);
        abort_unless($record->created_by === $request->user()->id || $request->user()->hasPermission(Permissions::PROJECTS_MANAGE), 403);
        $record->delete();

        return response()->noContent();
    }

    public function addComment(Request $request, int $task): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate(['body' => ['required', 'string', 'max:5000']]);
        $record = $this->visibleTask($request->user(), $task);
        $comment = new TaskComment;
        $comment->forceFill(['task_id' => $record->id, 'user_id' => $request->user()->id, 'body' => trim($input['body'])])->save();
        ProjectActivity::record($record->project_id, $request->user(), 'comment.added', "commented on {$record->name}", $record->id);
        CrmNotification::send($record->watcherIds(), $request->user(), 'task.comment',
            "{$request->user()->name} commented on {$record->name}", $comment->body, "/admin/tasks/{$record->id}");

        return response()->json(['data' => $this->presentComment($comment->load('author:id,name'), $request->user())], 201);
    }

    public function deleteComment(Request $request, int $comment): Response
    {
        $record = TaskComment::findOrFail($comment);
        $this->visibleTask($request->user(), $record->task_id);
        abort_unless($record->user_id === $request->user()->id || $request->user()->hasPermission(Permissions::PROJECTS_MANAGE), 403);
        $record->moveToTrash($request->user());

        return response()->noContent();
    }

    /** @return array<string, mixed> */
    public static function presentItem(TaskChecklistItem $item): array
    {
        return [
            'id' => $item->id,
            'body' => $item->body,
            'done' => $item->done_at !== null,
            'done_at' => $item->done_at?->toISOString(),
            'done_by' => $item->relationLoaded('completer') ? $item->completer?->name : null,
            'assigned_to' => $item->relationLoaded('assignee') ? $item->assignee?->only(['id', 'name']) : null,
            'created_by' => $item->created_by,
        ];
    }

    /** @return array<string, mixed> */
    public static function presentComment(TaskComment $comment, User $viewer): array
    {
        return [
            'id' => $comment->id,
            'body' => $comment->body,
            'author' => $comment->author ? ['id' => $comment->author->id, 'name' => $comment->author->name] : null,
            'created_at' => $comment->created_at->toISOString(),
            'can_delete' => $comment->user_id === $viewer->id || $viewer->hasPermission(Permissions::PROJECTS_MANAGE),
        ];
    }

    public static function visibleTasks(User $user): Builder
    {
        abort_unless($user->isStaff(), 403);

        return Task::query()->visibleToStaff($user);
    }

    private function visibleTask(User $user, int $task): Task
    {
        return self::visibleTasks($user)->findOrFail($task);
    }
}
