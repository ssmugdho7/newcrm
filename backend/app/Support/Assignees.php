<?php

namespace App\Support;

use App\Enums\UserRole;
use Illuminate\Database\Query\Builder;
use Illuminate\Validation\Rule;

/** The fields that put one or more staff members on a record. */
final class Assignees
{
    public const MAX = 100;

    /**
     * Active staff only, except people who are already on the record: they may stay after leaving the team.
     *
     * @param  list<int>  $current
     * @return array<string, list<mixed>>
     */
    public static function rules(array $current = [], ?string $single = null): array
    {
        $person = Rule::exists('users', 'id')->where(fn (Builder $query) => $query
            ->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])
            ->where(fn (Builder $allowed) => $allowed->whereNull('disabled_at')->orWhereIn('id', $current)));

        return [
            'assignee_ids' => ['sometimes', 'array', 'list', 'max:'.self::MAX],
            'assignee_ids.*' => ['bail', 'required', 'integer', 'distinct', $person],
            // One person: how the website asked before several people could be chosen.
            ...($single === null ? [] : [$single => ['sometimes', 'nullable', 'integer', $person]]),
        ];
    }

    /**
     * The people a validated request names, or null when it says nothing about them.
     *
     * @param  array<string, mixed>  $input
     * @return list<int>|null
     */
    public static function from(array $input, string $single = 'assigned_to'): ?array
    {
        if (array_key_exists('assignee_ids', $input)) {
            return array_values(array_map(intval(...), $input['assignee_ids'] ?? []));
        }

        return array_key_exists($single, $input) ? array_values(array_filter([(int) $input[$single]])) : null;
    }
}
