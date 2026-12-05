<?php

namespace App\Policies;

use App\Models\User;
use App\Support\PortalPermissions;

class ProjectPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->hasPortalPermission(PortalPermissions::PROJECTS);
    }
}
