<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name', 'description', 'status', 'priority', 'starts_on', 'due_on', 'client_visible', 'project_milestone_id', 'billable', 'hourly_rate_cents', 'is_public'])]
class Task extends Model
{
    use HasCrmTrash;

    public const STATUSES = ['not_started', 'in_progress', 'review', 'testing', 'completed'];

    public const STATUS_LABELS = ['not_started' => 'Not started', 'in_progress' => 'In progress', 'review' => 'Awaiting feedback', 'testing' => 'Testing', 'completed' => 'Completed'];

    public const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

    protected static function booted(): void
    {
        // When it was finished, for the overview per person and month.
        static::saving(function (self $task): void {
            if ($task->isDirty('status')) {
                $task->completed_at = $task->status === 'completed' ? ($task->completed_at ?? now()) : null;
            }
        });
    }

    protected function casts(): array
    {
        return ['is_public' => 'boolean', 'completed_at' => 'datetime', 'starts_on' => 'date:Y-m-d', 'due_on' => 'date', 'billable' => 'boolean', 'hourly_rate_cents' => 'integer', 'client_visible' => 'boolean', 'next_repeat_on' => 'immutable_date',
            'repeat_every' => 'integer', 'repeat_cycles' => 'integer', 'repeat_count' => 'integer'];
    }

    public const REPEAT_UNITS = ['day', 'week', 'month', 'year'];

    public function repeats(): bool
    {
        return $this->repeat_every !== null && $this->repeat_unit !== null;
    }

    /** The date one cycle after $from; months and years never overflow (31 Jan + 1 month = 28/29 Feb). */
    public function repeatAfter(CarbonImmutable $from): CarbonImmutable
    {
        $every = max(1, (int) $this->repeat_every);

        return match ($this->repeat_unit) {
            'day' => $from->addDays($every),
            'week' => $from->addWeeks($every),
            'year' => $from->addYearsNoOverflow($every),
            default => $from->addMonthsNoOverflow($every),
        };
    }

    /**
     * Creates this cycle's copy: same details, people and checklist (unticked), due on $on,
     * not repeating itself. The original keeps the schedule.
     */
    public function createRepeat(CarbonImmutable $on): self
    {
        $copy = new self;
        $copy->forceFill([
            'name' => $this->name, 'description' => $this->description, 'status' => 'not_started', 'due_on' => $on->toDateString(),
            'priority' => $this->priority, 'project_milestone_id' => $this->project_milestone_id, 'billable' => $this->billable, 'hourly_rate_cents' => $this->hourly_rate_cents,
            'client_visible' => $this->client_visible, 'project_id' => $this->project_id, 'customer_account_id' => $this->customer_account_id,
            'lead_id' => $this->lead_id, 'agreement_id' => $this->agreement_id, 'sales_document_id' => $this->sales_document_id, 'support_ticket_id' => $this->support_ticket_id,
            'expense_id' => $this->expense_id, 'is_public' => $this->is_public, 'created_by' => $this->created_by, 'recurring_parent_id' => $this->id,
        ])->save();
        $copy->assignees()->sync($this->assignees()->pluck('users.id')->all());
        $copy->followers()->sync($this->followers()->pluck('users.id')->mapWithKeys(fn ($id): array => [$id => ['created_at' => now()]])->all());
        foreach ($this->checklistItems()->get() as $item) {
            (new TaskChecklistItem)->forceFill(['task_id' => $copy->id, 'body' => $item->body, 'position' => $item->position, 'assigned_to' => $item->assigned_to, 'created_by' => $item->created_by])->save();
        }

        return $copy;
    }

    public function milestone(): BelongsTo
    {
        return $this->belongsTo(ProjectMilestone::class, 'project_milestone_id');
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function salesDocument(): BelongsTo
    {
        return $this->belongsTo(SalesDocument::class);
    }

    public function supportTicket(): BelongsTo
    {
        return $this->belongsTo(SupportTicket::class);
    }

    public function expense(): BelongsTo
    {
        return $this->belongsTo(Expense::class);
    }

    public function files(): HasMany
    {
        return $this->hasMany(CustomerFile::class);
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(Lead::class);
    }

    public function recurringParent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'recurring_parent_id');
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
    /** Tasks linked to the customer directly, or through a project, contract or invoice of theirs. */
    #[Scope]
    protected function forCustomer(Builder $query, int $customer): void
    {
        $query->where(fn (Builder $any) => $any->where('customer_account_id', $customer)
            ->orWhereIn('project_id', Project::query()->where('customer_account_id', $customer)->select('id'))
            ->orWhereIn('agreement_id', Agreement::query()->where('customer_account_id', $customer)->select('id'))
            ->orWhereIn('sales_document_id', SalesDocument::query()->where('customer_account_id', $customer)->select('id')));
    }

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
            // A public one is for the whole team, unless its project is in Trash.
            ->orWhere(fn (Builder $public) => $public->where('is_public', true)->where(fn (Builder $live) => $live->whereNull('project_id')->orWhereHas('project')))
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
