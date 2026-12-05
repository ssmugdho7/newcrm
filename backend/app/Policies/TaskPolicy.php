<?php

namespace App\Policies;

use App\Models\Task;
use App\Models\User;
use App\Support\Permissions;

class TaskPolicy
{
    public function updateStatus(User $user, Task $task): bool
    {
        return $user->hasPermission(Permissions::PROJECTS_MANAGE)
            || ($user->isStaff() && $task->assignees()->whereKey($user->id)->exists())
            || ($user->isStaff() && $task->project_id === null && $task->created_by === $user->id);
    }
}
