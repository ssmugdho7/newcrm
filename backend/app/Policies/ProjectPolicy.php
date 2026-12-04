<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\User;

class ProjectPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->role === UserRole::Customer && $user->customer_account_id !== null;
    }
}
