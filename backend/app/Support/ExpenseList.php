<?php

namespace App\Support;

use App\Models\CustomerAccount;
use App\Models\Expense;
use App\Models\ExpenseCategory;
use App\Models\Project;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/** The filters and sorting of the Expenses page, shared by the list, its totals and the CSV file. */
final class ExpenseList
{
    public const STATES = ['billable', 'non_billable', 'unbilled', 'billed', 'repeating', 'no_receipt'];

    public const SORTS = ['number', 'category', 'amount', 'name', 'date', 'project', 'customer', 'reference', 'method'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:100'],
            'category' => ['nullable', 'string', Rule::in(array_keys(ExpenseCategory::names()))],
            'state' => ['nullable', Rule::in(self::STATES)],
            'year' => ['nullable', 'integer', 'between:2000,2100'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
            'amount_from' => ['nullable', 'integer', 'min:0'],
            'amount_to' => ['nullable', 'integer', 'min:0'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'project' => ['nullable', 'integer', 'min:1'],
            'paid_with' => ['nullable', 'integer', 'min:1'],
            'method' => ['nullable', Rule::in(Expense::METHODS)],
            'parent' => ['nullable', 'integer', 'min:1'],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<Expense>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input): void
    {
        foreach (['category' => 'category', 'customer' => 'customer_account_id', 'project' => 'project_id', 'paid_with' => 'paid_from_account_id', 'method' => 'payment_method', 'parent' => 'recurring_parent_id'] as $name => $column) {
            if (filled($input[$name] ?? null)) {
                $query->where("expenses.{$column}", $input[$name]);
            }
        }
        if (isset($input['year'])) {
            self::year($query, (int) $input['year']);
        }
        foreach (['from' => ['spent_on', '>='], 'to' => ['spent_on', '<=']] as $name => [$column, $operator]) {
            if (isset($input[$name])) {
                $query->whereDate("expenses.{$column}", $operator, $input[$name]);
            }
        }
        if (isset($input['amount_from'])) {
            $query->where('expenses.amount_cents', '>=', $input['amount_from']);
        }
        if (isset($input['amount_to'])) {
            $query->where('expenses.amount_cents', '<=', $input['amount_to']);
        }
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            $query->where(fn (Builder $any) => $any->whereLike('expenses.title', $match)->orWhereLike('expenses.vendor', $match)->orWhereLike('expenses.reference', $match)
                ->orWhereHas('customerAccount', fn (Builder $customer) => $customer->whereLike('name', $match))
                ->orWhereHas('project', fn (Builder $project) => $project->whereLike('name', $match)));
        }
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state']);
        }
    }

    /** @param Builder<Expense> $query */
    public static function year(Builder $query, int $year): void
    {
        $query->whereDate('expenses.spent_on', '>=', "{$year}-01-01")->whereDate('expenses.spent_on', '<=', "{$year}-12-31");
    }

    /** @param Builder<Expense> $query */
    public static function state(Builder $query, string $state): void
    {
        match ($state) {
            'billable' => $query->where('billable', true),
            'non_billable' => $query->where('billable', false),
            'unbilled' => $query->where('billable', true)->unbilled(),
            'billed' => $query->whereHas('billedDocument', fn (Builder $invoice) => $invoice->where('status', '!=', 'void')),
            'repeating' => $query->whereNotNull('repeat_every'),
            'no_receipt' => $query->whereDoesntHave('files'),
        };
    }

    /**
     * @param  Builder<Expense>  $query
     * @param  array<string, mixed>  $input
     */
    public static function sort(Builder $query, array $input): void
    {
        $sort = $input['sort'] ?? 'date';
        $direction = $input['direction'] ?? 'desc';
        match ($sort) {
            'number' => null,
            'category' => $query->orderBy(ExpenseCategory::query()->select('name')->whereColumn('expense_categories.key', 'expenses.category'), $direction),
            'project' => $query->orderBy(Project::withTrashed()->select('name')->whereColumn('projects.id', 'expenses.project_id'), $direction),
            'customer' => $query->orderBy(CustomerAccount::query()->select('name')->whereColumn('customer_accounts.id', 'expenses.customer_account_id'), $direction),
            default => $query->orderBy('expenses.'.['amount' => 'amount_cents', 'name' => 'title', 'date' => 'spent_on', 'reference' => 'reference', 'method' => 'payment_method'][$sort], $direction),
        };
        $query->orderBy('expenses.id', $sort === 'number' ? $direction : 'desc');
    }
}
