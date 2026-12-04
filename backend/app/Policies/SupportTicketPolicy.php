<?php

namespace App\Policies;

use App\Enums\UserRole;
use App\Models\SupportTicket;
use App\Models\User;

class SupportTicketPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->isStaff() || $this->create($user);
    }

    public function create(User $user): bool
    {
        return $user->role === UserRole::Customer && $user->customer_account_id !== null;
    }

    public function manage(User $user, SupportTicket $ticket): bool
    {
        return $user->role === UserRole::Admin
            || ($user->role === UserRole::Staff && (int) $ticket->assigned_to === $user->id);
    }
}
