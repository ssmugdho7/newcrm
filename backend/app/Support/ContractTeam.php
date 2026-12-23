<?php

namespace App\Support;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CrmNotification;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Who works on a contract, and whether only they may open it. Being assigned doesn't give the permission to
 * see contracts: only people who have it can be chosen. Agreement's global scope keeps the others out.
 */
final class ContractTeam
{
    /** The fields these rules add to a form. */
    public const FIELDS = ['assignee_ids', 'restricted'];

    /** @return array<string, list<mixed>> */
    public static function rules(?int $agreement): array
    {
        $current = $agreement === null ? [] : DB::table('agreement_assignees')->where('agreement_id', $agreement)->pluck('user_id')->map(fn ($id): int => (int) $id)->all();

        return ['restricted' => ['sometimes', 'boolean'], ...Assignees::rules($current)];
    }

    /** Active staff who may open contracts. @return Collection<int, array{id: int, name: string}> */
    public static function staff(): Collection
    {
        return self::allowed(User::query()->whereNull('disabled_at'))->orderBy('name')->get(['id', 'name'])->map(fn (User $person): array => ['id' => $person->id, 'name' => $person->name]);
    }

    /** @param array<string, mixed> $input */
    public static function save(User $actor, Agreement $record, array $input): void
    {
        if ($record->kind !== 'contract' || array_intersect(self::FIELDS, array_keys($input)) === []) {
            return;
        }
        if (isset($input['restricted'])) {
            $record->restricted = (bool) $input['restricted'];
            $record->saveQuietly();
        }
        $before = $record->assignees()->pluck('users.id')->all();
        $people = Assignees::from($input) ?? $before;
        $added = array_values(array_diff($people, $before));
        if ($added !== [] && self::allowed(User::query()->whereKey($added))->count() !== count($added)) {
            throw ValidationException::withMessages(['assignee_ids' => 'Choose people whose permissions let them see contracts.']);
        }
        if ($record->restricted && ! $actor->isAdmin() && $record->created_by !== $actor->id && ! in_array($actor->id, $people, true)) {
            throw ValidationException::withMessages(['assignee_ids' => 'Add yourself too, or you would lose this contract.']);
        }
        $record->assignees()->sync($people);
        $record->unsetRelation('assignees');
        CrmNotification::send($added, $actor, 'agreement.assigned', "You were assigned to contract {$record->number()}", $record->title, "/admin/agreements/{$record->id}");
    }

    /** @param Builder<User> $people @return Builder<User> */
    private static function allowed(Builder $people): Builder
    {
        return $people->where(fn (Builder $any) => $any->where('role', UserRole::Admin)
            ->orWhere(fn (Builder $staff) => $staff->where('role', UserRole::Staff)
                ->where(fn (Builder $grant) => $grant->whereJsonContains('permissions', Permissions::SALES_VIEW)->orWhereJsonContains('permissions', Permissions::SALES_MANAGE))));
    }
}
