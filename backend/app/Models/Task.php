<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name', 'description', 'status', 'due_on', 'client_visible'])]
class Task extends Model
{
    use HasCrmTrash;

    public const STATUSES = ['not_started', 'in_progress', 'review', 'completed'];

    protected function casts(): array
    {
        return ['due_on' => 'date', 'client_visible' => 'boolean'];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function isStandalone(): bool
    {
        return $this->project_id === null;
    }

    /**
     * Tasks a staff member can see. Project tasks follow project membership. Standalone tasks
     * are seen by their creator, assignees and followers, and by staff who manage projects.
     *
     * @param  Builder<Task>  $query
     */
    #[Scope]
    protected function visibleToStaff(Builder $query, User $user): void
    {
        if (! $user->isStaff()) {
            $query->whereRaw('1 = 0');

            return;
        }
        if ($user->hasPermission(Permissions::PROJECTS_MANAGE)) {
            // Every live project (not one in Trash) plus every standalone task.
            $query->where(fn (Builder $scope) => $scope->whereNull('project_id')->orWhereHas('project'));

            return;
        }
        $query->where(fn (Builder $scope) => $scope
            ->whereHas('project', fn (Builder $project) => $project->forStaff($user))
            ->orWhere(fn (Builder $own) => $own->whereNull('project_id')->where(fn (Builder $mine) => $mine
                ->where('created_by', $user->id)
                ->orWhereHas('assignees', fn (Builder $staff) => $staff->whereKey($user->id))
                ->orWhereHas('followers', fn (Builder $staff) => $staff->whereKey($user->id)))));
    }

    public function assignees(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'task_assignments');
    }

    /** Staff who hear about comments and status changes without being assigned. */
    public function followers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'task_followers')->withPivot('created_at');
    }

    /** @return list<int> Assignees and followers, for task notifications. */
    public function watcherIds(): array
    {
        return $this->assignees()->pluck('users.id')->merge($this->followers()->pluck('users.id'))
            ->map(fn ($id): int => (int) $id)->unique()->values()->all();
    }

    public function checklistItems(): HasMany
    {
        return $this->hasMany(TaskChecklistItem::class)->orderBy('position')->orderBy('id');
    }

    public function comments(): HasMany
    {
        return $this->hasMany(TaskComment::class)->orderBy('id');
    }

    public function timeEntries(): HasMany
    {
        return $this->hasMany(TimeEntry::class);
    }
}
