<?php

namespace App\Models;

use App\Enums\SupportTicketStatus;
use App\Enums\UserRole;
use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['subject', 'status', 'priority', 'assigned_to', 'customer_account_id', 'contact_id'])]
class SupportTicket extends Model
{
    use HasCrmTrash;

    public const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

    protected function casts(): array
    {
        return ['status' => SupportTicketStatus::class];
    }

    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        match ($user->role) {
            UserRole::Admin => null,
            UserRole::Staff => $user->hasPermission(Permissions::SUPPORT_MANAGE) ? null : $query->where('assigned_to', $user->id),
            UserRole::Customer => $query->where('contact_id', $user->id)
                ->where('customer_account_id', $user->customer_account_id),
        };
    }

    public function attachments(): HasMany
    {
        return $this->hasMany(SupportAttachment::class);
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(User::class, 'contact_id');
    }

    public function assignee(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_to');
    }

    public function replies(): HasMany
    {
        return $this->hasMany(SupportReply::class);
    }
}
