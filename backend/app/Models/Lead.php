<?php

namespace App\Models;

use App\Enums\LeadSource;
use App\Enums\LeadStatus;
use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Database\Factories\LeadFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['name', 'email', 'phone', 'status', 'source'])]
class Lead extends Model
{
    /** @use HasFactory<LeadFactory> */
    use HasCrmTrash;

    use HasFactory;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'status' => LeadStatus::class,
            'source' => LeadSource::class,
        ];
    }

    /** @return BelongsToMany<User, $this> */
    public function assignees(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'lead_assignments');
    }

    /** @param Builder<Lead> $query */
    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        if ($user->hasPermission(Permissions::LEADS_VIEW_ALL)) {
            return;
        }

        if (! $user->isStaff()) {
            $query->whereRaw('1 = 0');

            return;
        }

        $query->where(fn (Builder $scope) => $scope
            ->where('created_by', $user->id)
            ->orWhereHas('assignees', fn (Builder $staff) => $staff->whereKey($user->id)));
    }
}
