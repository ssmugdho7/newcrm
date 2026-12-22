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
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

#[Fillable(['subject', 'status', 'priority', 'support_department_id', 'customer_account_id', 'contact_id'])]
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
            // Staff without the support grant see tickets assigned to them and tickets in their departments.
            UserRole::Staff => $user->hasPermission(Permissions::SUPPORT_MANAGE) ? null : $query->where(fn (Builder $mine) => $mine
                ->whereIn('id', DB::table('support_ticket_assignees')->where('user_id', $user->id)->select('support_ticket_id'))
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

    public function department(): BelongsTo
    {
        return $this->belongsTo(SupportDepartment::class, 'support_department_id');
    }

    /** @return BelongsToMany<User, $this> */
    public function assignees(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'support_ticket_assignees')->orderBy('name');
    }

    /** @return list<int> */
    public function assigneeIds(): array
    {
        return DB::table('support_ticket_assignees')->where('support_ticket_id', $this->id)->pluck('user_id')->map(fn ($id): int => (int) $id)->all();
    }

    public function replies(): HasMany
    {
        return $this->hasMany(SupportReply::class);
    }
}
