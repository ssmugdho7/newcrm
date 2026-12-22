<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\SupportDepartment;
use App\Models\SupportTicket;
use App\Models\User;
use App\Support\Permissions;
use App\Support\PortalPermissions;

class SupportTicketPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->isStaff() || $this->create($user);
    }

    public function create(User $user): bool
    {
        return $user->hasPortalPermission(PortalPermissions::SUPPORT);
    }

    public function manage(User $user, SupportTicket $ticket): bool
    {
        return $user->hasPermission(Permissions::SUPPORT_MANAGE)
            || ($user->role === UserRole::Staff && ($ticket->assignees()->whereKey($user->id)->exists()
                || ($ticket->support_department_id !== null && in_array((int) $ticket->support_department_id, SupportDepartment::idsFor($user), true))));
    }
}
