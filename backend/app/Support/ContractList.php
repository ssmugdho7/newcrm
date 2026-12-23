<?php

namespace App\Support;

use App\Models\Agreement;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/**
 * The filters of the Contracts page, shared by the list, its CSV file and its counters. The states follow the
 * legacy contract summary: "expiring" is the next 7 days, "recent" the last 7. Withdrawn and declined
 * contracts are in none of the date states, because they no longer run.
 */
final class ContractList
{
    public const STATES = ['active', 'expiring', 'expired', 'recent', 'signed', 'unsigned', 'waiting', 'draft', 'hidden'];

    /** How many days "about to expire" and "recently added" cover. */
    public const DAYS = 7;

    public const SORTS = ['number', 'title', 'value', 'starts_on', 'ends_on', 'created_at'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'state' => ['nullable', Rule::in(self::STATES)],
            'type' => ['nullable', 'integer', 'min:0'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'project' => ['nullable', 'integer', 'min:1'],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<Agreement>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input): void
    {
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state']);
        }
        if (isset($input['type'])) {
            // 0 finds the contracts without a type.
            (int) $input['type'] === 0 ? $query->whereNull('contract_type_id') : $query->where('contract_type_id', $input['type']);
        }
        if (isset($input['customer'])) {
            $query->where('customer_account_id', $input['customer']);
        }
        if (isset($input['project'])) {
            $query->where('project_id', $input['project']);
        }
    }

    /** @param Builder<Agreement> $query */
    public static function sort(Builder $query, array $input): void
    {
        $direction = $input['direction'] ?? 'desc';
        $column = ['number' => 'id', 'value' => 'value_cents'][$input['sort'] ?? ''] ?? ($input['sort'] ?? 'id');
        $query->orderBy($column, $direction);
        if ($column !== 'id') {
            $query->orderBy('id', 'desc');
        }
    }

    /** @param Builder<Agreement> $query */
    public static function state(Builder $query, string $state): void
    {
        $today = BusinessDay::today();
        $running = fn (Builder $scope) => $scope->whereNotIn('status', ['void', 'declined']);
        match ($state) {
            'active' => $running($query)->where(fn (Builder $any) => $any->whereNull('ends_on')->orWhere('ends_on', '>=', $today->toDateString())),
            'expired' => $running($query)->where('ends_on', '<', $today->toDateString()),
            'expiring' => $running($query)->where('ends_on', '>=', $today->toDateString())->where('ends_on', '<', $today->addDays(self::DAYS + 1)->toDateString()),
            'recent' => $query->where('created_at', '>=', now()->subDays(self::DAYS)),
            'signed' => $query->where('status', 'accepted'),
            'unsigned' => $query->where('status', '!=', 'accepted'),
            'waiting' => $query->where('status', 'sent')->where('hidden_from_customer', false),
            'draft' => $query->where('status', 'draft'),
            'hidden' => $query->where('hidden_from_customer', true),
        };
    }
}
