<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\Lead;
use App\Models\User;

class LeadPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->isStaff();
    }

    public function create(User $user): bool
    {
        return $user->isStaff();
    }

    public function update(User $user, Lead $lead): bool
    {
        return $user->role === UserRole::Admin
            || ($user->isStaff() && (
                $lead->created_by === $user->id
                || $lead->assignees()->whereKey($user->id)->exists()
            ));
    }
}
