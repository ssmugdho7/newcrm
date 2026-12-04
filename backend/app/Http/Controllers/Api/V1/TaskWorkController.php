<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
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
        $input = $request->validate(['body' => ['required', 'string', 'max:200']]);
        $record = $this->visibleTask($request->user(), $task);
        abort_if($record->checklistItems()->count() >= 100, 422, 'A task can have up to 100 checklist items.');
        $item = new TaskChecklistItem;
        $item->forceFill([
            'task_id' => $record->id,
            'body' => trim($input['body']),
            'position' => (int) $record->checklistItems()->max('position') + 1,
            'created_by' => $request->user()->id,
        ])->save();

        return response()->json(['data' => $this->presentItem($item)], 201);
    }

    public function updateChecklistItem(Request $request, int $item): JsonResponse
    {
        abort_unless($request->user()->isStaff(), 403);
        $input = $request->validate([
            'done' => ['sometimes', 'boolean'],
            'body' => ['sometimes', 'required', 'string', 'max:200'],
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
            $record->save();

            return $record;
        });

        return response()->json(['data' => $this->presentItem($record->load('completer:id,name'))]);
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
        CrmNotification::send($record->assignees()->pluck('users.id'), $request->user(), 'task.comment',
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

        return Task::query()->whereHas('project', fn ($project) => $project->forStaff($user));
    }

    private function visibleTask(User $user, int $task): Task
    {
        return self::visibleTasks($user)->findOrFail($task);
    }
}
