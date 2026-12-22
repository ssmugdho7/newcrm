<?php

namespace App\Support;

use App\Enums\UserRole;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;

/** Who work can be given to: active administrators and staff, any number of them up to a sensible limit. */
final class AssignableStaff
{
    public const MAX = 30;

    /** @return array<string, list<mixed>> validation rules for a list of staff ids */
    public static function rules(string $field = 'assignee_ids'): array
    {
        return [
            $field => ['sometimes', 'array', 'list', 'max:'.self::MAX],
            $field.'.*' => ['bail', 'required', 'integer', 'distinct', self::exists()],
        ];
    }

    public static function exists(): Exists
    {
        return Rule::exists('users', 'id')->whereIn('role', [UserRole::Admin->value, UserRole::Staff->value])->whereNull('disabled_at');
    }
}
