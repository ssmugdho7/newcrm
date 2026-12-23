<?php

namespace App\Support;

use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\ProjectStatus;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/** The filters and sorting of the Projects page, shared by the list, its counters, its timeline and its CSV file. */
final class ProjectList
{
    /** The legacy cards over the list, and the shortcuts beside them. */
    public const STATES = ['active', 'overdue', 'permitted', 'finished', 'mine', 'pinned'];

    public const SORTS = ['number', 'name', 'customer', 'starts_on', 'deadline_on', 'status', 'cost', 'created_at'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:120'],
            'tag' => ['nullable', 'string', 'max:40'],
            'customer' => ['nullable', 'integer', 'min:1'],
            // One of the company's statuses by its number, or a phase for projects nobody gave a status yet.
            'status' => ['nullable', 'string', 'regex:/^(\d{1,15}|'.implode('|', Project::STATUSES).')$/'],
            'state' => ['nullable', Rule::in(self::STATES)],
            'member' => ['nullable', 'integer', 'min:1'],
            'billing' => ['nullable', Rule::in(Project::BILLING_TYPES)],
            'start_from' => ['nullable', 'date_format:Y-m-d'],
            'start_to' => ['nullable', 'date_format:Y-m-d'],
            'deadline_from' => ['nullable', 'date_format:Y-m-d'],
            'deadline_to' => ['nullable', 'date_format:Y-m-d'],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<Project>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input, User $viewer): void
    {
        abort_if(($input['sort'] ?? null) === 'cost' && ! Project::showsMoney($viewer), 403);
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            $query->where(fn (Builder $any) => $any->whereLike('projects.name', $match)
                ->orWhereHas('customerAccount', fn (Builder $customer) => $customer->whereLike('name', $match)));
        }
        if (isset($input['customer'])) {
            $query->where('projects.customer_account_id', $input['customer']);
        }
        if (filled($input['status'] ?? null)) {
            ctype_digit($input['status']) ? $query->where('project_status_id', $input['status'])
                : $query->whereNull('project_status_id')->where('projects.status', $input['status']);
        }
        if (isset($input['member'])) {
            $query->whereHas('members', fn (Builder $member) => $member->whereKey($input['member']));
        }
        if (filled($input['billing'] ?? null)) {
            $query->where('billing_type', $input['billing']);
        }
        foreach (['start' => 'starts_on', 'deadline' => 'deadline_on'] as $name => $column) {
            foreach (['from' => '>=', 'to' => '<='] as $end => $operator) {
                if (isset($input["{$name}_{$end}"])) {
                    $query->where($column, $operator, $input["{$name}_{$end}"]);
                }
            }
        }
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state'], $viewer);
        }
    }

    /** @param Builder<Project> $query */
    public static function state(Builder $query, string $state, User $viewer): void
    {
        match ($state) {
            'active' => $query->whereNotIn('projects.status', Project::CLOSED),
            'overdue' => $query->whereNotIn('projects.status', Project::CLOSED)->where('deadline_on', '<', BusinessDay::date()),
            // A permit the city issued, whatever came after it.
            'permitted' => $query->whereHas('permits', fn (Builder $permit) => $permit->whereIn('stage', ['issued', 'rough', 'final_passed'])),
            'finished' => $query->where('projects.status', 'completed'),
            'mine' => $query->whereHas('members', fn (Builder $member) => $member->whereKey($viewer->id)),
            'pinned' => $query->whereHas('pins', fn (Builder $person) => $person->whereKey($viewer->id)),
        };
    }

    /**
     * @param  Builder<Project>  $query
     * @param  array<string, mixed>  $input
     */
    public static function sort(Builder $query, array $input): void
    {
        $direction = $input['direction'] ?? 'asc';
        $sort = $input['sort'] ?? null;
        match ($sort) {
            null, 'number' => null,
            // Projects without a date or a price go last either way.
            'starts_on', 'deadline_on' => $query->orderByRaw("{$sort} is null")->orderBy($sort, $direction),
            'cost' => $query->orderByRaw('cost_cents is null')->orderBy('cost_cents', $direction),
            'customer' => $query->orderBy(CustomerAccount::query()->select('name')->whereColumn('customer_accounts.id', 'projects.customer_account_id'), $direction),
            'status' => $query->orderByRaw('project_status_id is null')->orderBy(ProjectStatus::query()->select('position')->whereColumn('project_statuses.id', 'projects.project_status_id'), $direction),
            default => $query->orderBy("projects.{$sort}", $direction),
        };
        $query->orderBy('projects.id', $sort === 'number' ? $direction : 'desc');
    }
}
