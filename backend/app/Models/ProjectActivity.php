<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/** Append-only feed of what happened on a project, for the staff timeline. */
class ProjectActivity extends Model
{
    public const UPDATED_AT = null;

    protected function casts(): array
    {
        return ['created_at' => 'datetime'];
    }

    /** Standalone tasks (no project) have no project timeline, so nothing is recorded for them. */
    public static function record(?int $projectId, ?User $actor, string $action, string $summary, ?int $taskId = null): void
    {
        if ($projectId === null) {
            return;
        }
        $activity = new self;
        $activity->forceFill([
            'project_id' => $projectId,
            'task_id' => $taskId,
            'user_id' => $actor?->id,
            'action' => $action,
            'summary' => Str::limit($summary, 297),
        ])->save();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(Task::class);
    }
}
