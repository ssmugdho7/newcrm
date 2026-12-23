<?php

namespace App\Support;

use App\Models\RecordTag;
use App\Models\Task;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/** The filters and sorting of the Tasks page, shared by the list, the board, the counters and the CSV file. */
final class TaskList
{
    /** "open" is everything that isn't completed. */
    public const STATES = ['open', 'mine', 'following', 'unassigned', 'today', 'overdue', 'week', 'upcoming', 'recurring', 'billable', 'billed'];

    /** What a task can be about, with its column. */
    public const RELATED = [
        'project' => 'project_id', 'customer' => 'customer_account_id', 'lead' => 'lead_id', 'agreement' => 'agreement_id', 'document' => 'sales_document_id',
        'ticket' => 'support_ticket_id', 'expense' => 'expense_id',
    ];

    public const SORTS = ['number', 'name', 'status', 'priority', 'starts_on', 'due_on', 'created_at'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        $day = ['nullable', 'date_format:Y-m-d'];

        return [
            'project_id' => ['sometimes', 'integer', 'min:1'],
            'standalone' => ['sometimes', 'boolean'],
            'status' => ['nullable', Rule::in(Task::STATUSES)],
            'state' => ['nullable', Rule::in(self::STATES)],
            'priority' => ['nullable', Rule::in(Task::PRIORITIES)],
            'member' => ['nullable', 'integer', 'min:1'],
            'about' => ['nullable', Rule::in(array_keys(self::RELATED))],
            'tag' => ['nullable', 'string', 'max:40'],
            'q' => ['nullable', 'string', 'max:100'],
            'mine' => ['sometimes', 'boolean'],
            // Unfinished tasks whose due date has passed, or falls within the next seven days.
            'due' => ['nullable', Rule::in(['overdue', 'week'])],
            'customer' => ['nullable', 'integer', 'min:1'],
            'lead' => ['nullable', 'integer', 'min:1'],
            'ticket' => ['nullable', 'integer', 'min:1'],
            'expense' => ['nullable', 'integer', 'min:1'],
            'milestone' => ['nullable', 'integer', 'min:1'],
            'start_from' => $day, 'start_to' => $day, 'due_from' => $day, 'due_to' => $day,
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<Task>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input, User $viewer): void
    {
        foreach (['project_id' => 'project_id', 'status' => 'status', 'priority' => 'priority', 'milestone' => 'project_milestone_id', 'lead' => 'lead_id', 'ticket' => 'support_ticket_id', 'expense' => 'expense_id'] as $name => $column) {
            if (filled($input[$name] ?? null)) {
                $query->where("tasks.{$column}", $input[$name]);
            }
        }
        if (filter_var($input['standalone'] ?? false, FILTER_VALIDATE_BOOL)) {
            $query->whereNull('project_id');
        }
        if (filled($input['about'] ?? null)) {
            $query->whereNotNull('tasks.'.self::RELATED[$input['about']]);
        }
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            $query->where(fn (Builder $any) => $any->whereLike('tasks.name', $match)
                ->orWhereHas('project', fn (Builder $project) => $project->whereLike('name', $match))
                ->orWhereHas('customerAccount', fn (Builder $customer) => $customer->whereLike('name', $match)));
        }
        if (isset($input['customer'])) {
            $query->forCustomer((int) $input['customer']);
        }
        if (isset($input['member'])) {
            $query->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($input['member']));
        }
        if (filter_var($input['mine'] ?? false, FILTER_VALIDATE_BOOL)) {
            self::state($query, 'mine', $viewer);
        }
        foreach (['start' => 'starts_on', 'due' => 'due_on'] as $name => $column) {
            foreach (['from' => '>=', 'to' => '<='] as $end => $operator) {
                if (isset($input["{$name}_{$end}"])) {
                    $query->whereDate("tasks.{$column}", $operator, $input["{$name}_{$end}"]);
                }
            }
        }
        if (filled($input['due'] ?? null)) {
            self::state($query, $input['due'], $viewer);
            $query->orderBy('due_on');
        }
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state'], $viewer);
        }
        RecordTag::filter($query, $viewer, $input['tag'] ?? null, 'task');
    }

    /** @param Builder<Task> $query */
    public static function state(Builder $query, string $state, User $viewer): void
    {
        $today = BusinessDay::today();
        if (in_array($state, ['open', 'overdue', 'week', 'today', 'upcoming', 'unassigned'], true)) {
            $query->where('tasks.status', '!=', 'completed');
        }
        match ($state) {
            'open' => null,
            'mine' => $query->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($viewer->id)),
            'following' => $query->whereHas('followers', fn (Builder $staff) => $staff->whereKey($viewer->id)),
            'unassigned' => $query->whereDoesntHave('assignees'),
            'overdue' => $query->where('due_on', '<', $today->toDateString()),
            'week' => $query->where('due_on', '>=', $today->toDateString())->where('due_on', '<', $today->addDays(8)->toDateString()),
            // Work for today: due today, or started and not due yet.
            'today' => $query->where(fn (Builder $any) => $any->whereDate('due_on', $today->toDateString())
                ->orWhere(fn (Builder $running) => $running->whereDate('starts_on', '<=', $today->toDateString())->whereDate('due_on', '>=', $today->toDateString()))),
            'upcoming' => $query->whereDate('starts_on', '>', $today->toDateString()),
            'recurring' => $query->whereNotNull('repeat_every'),
            'billable' => $query->where('billable', true),
            'billed' => $query->whereHas('timeEntries', fn (Builder $time) => $time->whereNotNull('billed_document_id')),
        };
    }

    /**
     * @param  Builder<Task>  $query
     * @param  array<string, mixed>  $input
     */
    public static function sort(Builder $query, array $input): void
    {
        $sort = $input['sort'] ?? 'number';
        $direction = $input['direction'] ?? 'desc';
        $ranks = fn (string $column, array $order): string => "case tasks.{$column} ".implode(' ', array_map(fn (string $value, int $rank): string => "when '{$value}' then {$rank}", $order, array_keys($order))).' else 99 end';
        match ($sort) {
            'number' => null,
            'status' => $query->orderByRaw($ranks('status', Task::STATUSES).' '.$direction),
            'priority' => $query->orderByRaw($ranks('priority', Task::PRIORITIES).' '.$direction),
            // Tasks without a date go last either way.
            'starts_on', 'due_on' => $query->orderByRaw("tasks.{$sort} is null")->orderBy("tasks.{$sort}", $direction),
            default => $query->orderBy("tasks.{$sort}", $direction),
        };
        $query->orderBy('tasks.id', $sort === 'number' ? $direction : 'desc');
    }
}
