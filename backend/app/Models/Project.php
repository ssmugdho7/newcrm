<?php

namespace App\Models;

use App\Support\BusinessDay;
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
use Illuminate\Validation\ValidationException;

#[Fillable(['name', 'status', 'summary', 'client_visible', 'permit_required', 'starts_on', 'deadline_on', 'scope_of_work', 'billing_type', 'cost_cents', 'rate_cents', 'estimated_hours', 'progress'])]
class Project extends Model
{
    use HasCrmTrash;

    /** @use HasFactory<ProjectFactory> */
    use HasFactory;

    /** The phases. The company's own statuses (ProjectStatus) each belong to one of them. */
    public const STATUSES = ['planning', 'in_progress', 'completed', 'cancelled'];

    /** Phases with no work left. */
    public const CLOSED = ['completed', 'cancelled'];

    public const BILLING_TYPES = ['fixed', 'project_hours', 'task_hours'];

    protected function casts(): array
    {
        return ['client_visible' => 'boolean', 'permit_required' => 'boolean', 'starts_on' => 'date:Y-m-d',
            'deadline_on' => 'date:Y-m-d', 'finished_on' => 'date:Y-m-d', 'cost_cents' => 'integer', 'rate_cents' => 'integer', 'estimated_hours' => 'float', 'progress' => 'integer'];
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

    public function projectStatus(): BelongsTo
    {
        return $this->belongsTo(ProjectStatus::class);
    }

    /** People who keep this project at the top of their list. */
    public function pins(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'project_pins');
    }

    public function milestones(): HasMany
    {
        return $this->hasMany(ProjectMilestone::class);
    }

    public function permits(): HasMany
    {
        return $this->hasMany(ProjectPermit::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * Moves the project to one of the company's statuses, or only to a phase. The caller holds the lock and saves.
     * A project that needs a permit isn't finished until every permit passed its final inspection.
     */
    public function moveTo(?ProjectStatus $status, string $phase, bool $permitRequired = false): void
    {
        $phase = $status->phase ?? $phase;
        if ($phase === 'completed' && $this->status !== 'completed' && ($this->permit_required || $permitRequired) && ! ($this->exists && ProjectPermit::allowFinish($this))) {
            throw ValidationException::withMessages(['status' => ProjectPermit::FINISH_BLOCKED]);
        }
        if (($phase === 'completed') !== ($this->finished_on !== null)) {
            $this->finished_on = $phase === 'completed' ? BusinessDay::date() : null;
        }
        $this->status = $phase;
        $this->project_status_id = $status?->id;
    }

    /** What its status is called. */
    public function statusName(): string
    {
        return $this->projectStatus->name ?? ['planning' => 'Planning', 'in_progress' => 'In progress', 'completed' => 'Completed', 'cancelled' => 'Cancelled'][$this->status];
    }

    /** Set by hand, or the share of finished tasks (needs loadCount through withProgress). */
    public function progressPercent(): int
    {
        return match (true) {
            $this->status === 'completed' => 100,
            $this->progress !== null => $this->progress,
            (int) $this->tasks_count === 0 => 0,
            default => (int) floor($this->done_tasks_count * 100 / $this->tasks_count),
        };
    }

    #[Scope]
    protected function withProgress(Builder $query): void
    {
        $query->withCount(['tasks', 'tasks as done_tasks_count' => fn (Builder $task) => $task->where('status', 'completed')]);
    }

    /** What a project costs is for people who run projects or see sales, not for everybody on the crew. */
    public static function showsMoney(User $user): bool
    {
        return $user->hasPermission(Permissions::PROJECTS_MANAGE) || $user->hasPermission(Permissions::SALES_VIEW);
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
