<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\Task;
use App\Models\User;

class TaskPolicy
{
    public function updateStatus(User $user, Task $task): bool
    {
        return $user->role === UserRole::Admin
            || ($user->isStaff() && $task->assignees()->whereKey($user->id)->exists());
    }
}
