<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/**
 * Staff who share a record. The list is the truth; the record's older assigned_to column follows its
 * first person, so an earlier release still finds someone there.
 */
trait HasAssignees
{
    /** @return BelongsToMany<User, $this> */
    abstract public function assignees(): BelongsToMany;

    /**
     * Replaces who is assigned.
     *
     * @param  list<int>  $ids
     * @return list<int> the people who weren't assigned before
     */
    public function assignTo(array $ids): array
    {
        $changes = $this->assignees()->sync($ids);
        $this->unsetRelation('assignees');
        $this->forceFill(['assigned_to' => $ids[0] ?? null]);
        if ($changes['attached'] !== [] || $changes['detached'] !== []) {
            $this->updateTimestamps();
        }
        $this->save();

        return array_values(array_map(intval(...), $changes['attached']));
    }

    /** @return list<int> assigned people who still work here */
    public function activeAssigneeIds(): array
    {
        return $this->assignees()->whereNull('users.disabled_at')->pluck('users.id')->map(fn ($id): int => (int) $id)->all();
    }

    /** @return array{assigned_to: int|null, assigned_name: string|null, assignees: list<array{id: int, name: string}>} */
    public function assigneeSummary(): array
    {
        $people = $this->assignees->map(fn (User $user): array => ['id' => $user->id, 'name' => $user->name])->values()->all();

        return [
            'assigned_to' => $this->assigned_to,
            'assigned_name' => $people === [] ? null : implode(', ', array_column($people, 'name')),
            'assignees' => $people,
        ];
    }
}
