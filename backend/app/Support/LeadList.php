<?php

namespace App\Support;

use App\Models\Lead;
use App\Models\LeadStatus;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/** The filters and sorting of the Leads page, shared by the list, the board, the counters and the CSV file. */
final class LeadList
{
    /** "current" is every lead that isn't lost or junk; "cold" are open ones nobody contacted for two weeks. */
    public const STATES = ['current', 'mine', 'unassigned', 'cold', 'public', 'won', 'lost', 'junk'];

    public const COLD_DAYS = 14;

    public const SORTS = ['number', 'name', 'company', 'email', 'phone', 'value', 'status', 'source', 'last_contacted_at', 'created_at'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        $day = ['nullable', 'date_format:Y-m-d'];

        return [
            'q' => ['nullable', 'string', 'max:150'],
            'status' => ['nullable', 'string', Rule::exists('lead_statuses', 'key')],
            'source' => ['nullable', 'string', Rule::exists('lead_sources', 'key')],
            'state' => ['nullable', Rule::in(self::STATES)],
            'member' => ['nullable', 'integer', 'min:1'],
            'tag' => ['nullable', 'string', 'max:40'],
            // Part of the address: a street, city, state, ZIP code or country.
            'place' => ['nullable', 'string', 'max:100'],
            'value_from' => ['nullable', 'integer', 'min:0'],
            'value_to' => ['nullable', 'integer', 'min:0'],
            'created_from' => $day, 'created_to' => $day,
            'contacted_from' => $day, 'contacted_to' => $day,
            'assigned_from' => $day, 'assigned_to' => $day,
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<Lead>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input, User $viewer): void
    {
        foreach (['status', 'source'] as $filter) {
            if (filled($input[$filter] ?? null)) {
                $query->where("leads.{$filter}", $input[$filter]);
            }
        }
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            $query->where(fn (Builder $search) => $search->whereLike('name', $match)->orWhereLike('email', $match)->orWhereLike('phone', $match)
                ->orWhereLike('company', $match)->orWhereLike('address', $match)->orWhereLike('city', $match));
        }
        if (filled($input['place'] ?? null)) {
            $place = '%'.$input['place'].'%';
            $query->where(fn (Builder $any) => $any->whereLike('address', $place)->orWhereLike('city', $place)->orWhereLike('state', $place)
                ->orWhereLike('zip', $place)->orWhereLike('country', $place));
        }
        if (isset($input['member'])) {
            $query->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($input['member']));
        }
        if (filled($input['tag'] ?? null)) {
            $query->whereJsonContains('tags', $input['tag']);
        }
        foreach (['from' => '>=', 'to' => '<='] as $end => $operator) {
            if (isset($input["value_{$end}"])) {
                $query->where('value_cents', $operator, $input["value_{$end}"]);
            }
        }
        // A day on the list is a New York day.
        foreach (['created' => 'created_at', 'contacted' => 'last_contacted_at', 'assigned' => 'assigned_at'] as $name => $column) {
            if (isset($input["{$name}_from"])) {
                $query->where("leads.{$column}", '>=', BusinessDay::startOf($input["{$name}_from"]));
            }
            if (isset($input["{$name}_to"])) {
                $query->where("leads.{$column}", '<', BusinessDay::startOf($input["{$name}_to"])->addDay());
            }
        }
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state'], $viewer);
        } elseif (filled($input['status'] ?? null)) {
            // As in the counters: junk isn't in any status. Searching by name still finds it.
            $query->whereNull('junk_at');
        }
    }

    /** @param Builder<Lead> $query */
    public static function state(Builder $query, string $state, User $viewer): void
    {
        if ($state !== 'junk') {
            $query->whereNull('junk_at');
        }
        match ($state) {
            'current' => $query->whereNotIn('leads.status', LeadStatus::keysFor('lost')),
            'mine' => $query->whereHas('assignees', fn (Builder $staff) => $staff->whereKey($viewer->id)),
            'unassigned' => $query->whereDoesntHave('assignees')->whereNotIn('leads.status', LeadStatus::keysFor('won', 'lost')),
            'cold' => $query->whereNotIn('leads.status', LeadStatus::keysFor('won', 'lost'))->where('leads.created_at', '<', now()->subDays(self::COLD_DAYS))
                ->where(fn (Builder $quiet) => $quiet->whereNull('last_contacted_at')->orWhere('last_contacted_at', '<', now()->subDays(self::COLD_DAYS))),
            'public' => $query->where('is_public', true),
            'won', 'lost' => $query->whereIn('leads.status', LeadStatus::keysFor($state)),
            'junk' => $query->whereNotNull('junk_at'),
        };
    }

    /**
     * @param  Builder<Lead>  $query
     * @param  array<string, mixed>  $input
     */
    public static function sort(Builder $query, array $input): void
    {
        $sort = $input['sort'] ?? 'number';
        $direction = $input['direction'] ?? 'desc';
        $column = $sort === 'value' ? 'value_cents' : $sort;
        match ($sort) {
            'number' => null,
            'status' => $query->orderBy(LeadStatus::query()->select('position')->whereColumn('lead_statuses.key', 'leads.status'), $direction),
            'name', 'created_at', 'source' => $query->orderBy("leads.{$column}", $direction),
            // Leads without one go last either way.
            default => $query->orderByRaw("leads.{$column} is null")->orderBy("leads.{$column}", $direction),
        };
        $query->orderBy('leads.id', $sort === 'number' ? $direction : 'desc');
    }
}
