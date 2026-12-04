<?php

namespace App\Policies;

use App\Models\Lead;
use App\Models\User;
use App\Support\Permissions;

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
        return $user->hasPermission(Permissions::LEADS_VIEW_ALL)
            || ($user->isStaff() && (
                $lead->created_by === $user->id
                || $lead->assignees()->whereKey($user->id)->exists()
            ));
    }
}
