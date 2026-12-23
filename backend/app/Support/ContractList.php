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
    public const STATES = ['active', 'expiring', 'expired', 'recent', 'signed', 'unsigned', 'marked', 'waiting', 'draft', 'hidden'];

    /** How many days "about to expire" and "recently added" cover. */
    public const DAYS = 7;

    public const SORTS = ['number', 'title', 'value', 'starts_on', 'ends_on', 'created_at'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'state' => ['nullable', Rule::in(self::STATES)],
            // Kept apart from the state, so "expired" and "not signed" can be combined.
            'signature' => ['nullable', Rule::in(['signed', 'unsigned', 'marked'])],
            'type' => ['nullable', 'integer', 'min:0'],
            'types' => ['nullable', 'array', 'max:100'],
            'types.*' => ['integer', 'min:0'],
            'year' => ['nullable', 'integer', 'between:1990,2100'],
            'starts_from' => ['nullable', 'date_format:Y-m-d'],
            'starts_to' => ['nullable', 'date_format:Y-m-d'],
            'ends_from' => ['nullable', 'date_format:Y-m-d'],
            'ends_to' => ['nullable', 'date_format:Y-m-d'],
            'value_min' => ['nullable', 'integer', 'min:0'],
            'value_max' => ['nullable', 'integer', 'min:0'],
            'customer' => ['nullable', 'integer', 'min:1'],
            'lead' => ['nullable', 'integer', 'min:1'],
            'project' => ['nullable', 'integer', 'min:1'],
            'assigned' => ['nullable', 'integer', 'min:1'],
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
        if (filled($input['signature'] ?? null)) {
            self::state($query, $input['signature']);
        }
        if (isset($input['type'])) {
            // 0 finds the contracts without a type.
            (int) $input['type'] === 0 ? $query->whereNull('contract_type_id') : $query->where('contract_type_id', $input['type']);
        }
        if (! empty($input['types'])) {
            $types = array_map(intval(...), $input['types']);
            $query->where(fn (Builder $any) => $any->whereIn('contract_type_id', $types)->when(in_array(0, $types, true), fn (Builder $none) => $none->orWhereNull('contract_type_id')));
        }
        if (isset($input['year'])) {
            $query->whereBetween('starts_on', [$input['year'].'-01-01', $input['year'].'-12-31']);
        }
        foreach (['starts_from' => ['starts_on', '>='], 'starts_to' => ['starts_on', '<='], 'ends_from' => ['ends_on', '>='], 'ends_to' => ['ends_on', '<='], 'value_min' => ['value_cents', '>='], 'value_max' => ['value_cents', '<=']] as $name => [$column, $compare]) {
            if (isset($input[$name])) {
                $query->where($column, $compare, $input[$name]);
            }
        }
        if (isset($input['customer'])) {
            $query->where('customer_account_id', $input['customer']);
        }
        if (isset($input['lead'])) {
            $query->where('lead_id', $input['lead']);
        }
        if (isset($input['project'])) {
            $query->where('project_id', $input['project']);
        }
        if (isset($input['assigned'])) {
            $query->whereHas('assignees', fn (Builder $people) => $people->whereKey($input['assigned']));
        }
    }

    /** @param Builder<Agreement> $query */
    public static function sort(Builder $query, array $input): void
    {
        $direction = $input['direction'] ?? 'desc';
        $column = ['number' => 'id', 'value' => 'value_cents'][$input['sort'] ?? ''] ?? ($input['sort'] ?? 'id');
        if (in_array($column, ['starts_on', 'ends_on'], true)) {
            // Contracts without the date go last either way.
            $query->orderByRaw($column.' is null');
        }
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
            'marked' => $query->whereNotNull('marked_signed_at'),
            'waiting' => $query->where('status', 'sent')->where('hidden_from_customer', false),
            'draft' => $query->where('status', 'draft'),
            'hidden' => $query->where('hidden_from_customer', true),
        };
    }
}
