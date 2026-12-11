<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Database\Factories\ProjectFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name', 'status', 'summary', 'client_visible', 'permit_required', 'starts_on', 'scope_of_work'])]
class Project extends Model
{
    use HasCrmTrash;

    /** @use HasFactory<ProjectFactory> */
    use HasFactory;

    public const STATUSES = ['planning', 'in_progress', 'completed'];

    protected function casts(): array
    {
        return ['client_visible' => 'boolean', 'permit_required' => 'boolean', 'starts_on' => 'date:Y-m-d'];
    }

    public function changeOrders(): HasMany
    {
        return $this->hasMany(ProjectChangeOrder::class);
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function members(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'project_members');
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(Task::class);
    }

    #[Scope]
    protected function forStaff(Builder $query, User $user): void
    {
        if (! $user->isStaff()) {
            $query->whereRaw('1 = 0');

            return;
        }

        if (! $user->hasPermission(Permissions::PROJECTS_MANAGE)) {
            $query->whereHas('members', fn (Builder $member) => $member->whereKey($user->id));
        }
    }

    #[Scope]
    protected function forCustomer(Builder $query, User $user): void
    {
        if (! $user->hasPortalPermission(PortalPermissions::PROJECTS)) {
            $query->whereRaw('1 = 0');

            return;
        }

        $query->where('customer_account_id', $user->customer_account_id)->where('client_visible', true);
    }
}
