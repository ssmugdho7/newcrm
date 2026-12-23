<?php

namespace App\Models;

use App\Enums\SupportTicketStatus;
use App\Enums\UserRole;
use App\Support\HasAssignees;
use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['subject', 'status', 'priority', 'support_department_id', 'customer_account_id', 'contact_id', 'guest_name', 'guest_email', 'cc', 'project_id', 'support_service_id'])]
class SupportTicket extends Model
{
    use HasAssignees;
    use HasCrmTrash;

    public const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

    protected function casts(): array
    {
        return ['status' => SupportTicketStatus::class, 'cc' => 'array'];
    }

    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        match ($user->role) {
            UserRole::Admin => null,
            // Staff without the support grant see tickets assigned to them and tickets in their departments.
            UserRole::Staff => $user->hasPermission(Permissions::SUPPORT_MANAGE) ? null : $query->where(fn (Builder $mine) => $mine
                ->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($user->id))
                ->orWhereIn('support_department_id', SupportDepartment::idsFor($user))),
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

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function service(): BelongsTo
    {
        return $this->belongsTo(SupportService::class, 'support_service_id');
    }

    /** The ticket this one was added to. */
    public function mergedInto(): BelongsTo
    {
        return $this->belongsTo(self::class, 'merged_into_id');
    }

    /** Who asked: a contact of a customer, or somebody without an account. */
    public function personName(): ?string
    {
        return $this->contact?->name ?? $this->guest_name;
    }

    public function department(): BelongsTo
    {
        return $this->belongsTo(SupportDepartment::class, 'support_department_id');
    }

    /** @return BelongsToMany<User, $this> */
    public function assignees(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'support_ticket_assignees')->orderBy('name');
    }

    public function replies(): HasMany
    {
        return $this->hasMany(SupportReply::class);
    }
}
