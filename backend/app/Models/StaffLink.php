<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A website, supplier or phone number staff keep at hand. A private one is seen only by the person who added it. */
#[Fillable(['title', 'url', 'group_name', 'phone', 'email', 'notes', 'tags', 'is_private'])]
class StaffLink extends Model
{
    protected function casts(): array
    {
        return ['tags' => 'array', 'is_private' => 'boolean'];
    }

    #[Scope]
    protected function visibleTo(Builder $query, User $user): void
    {
        $query->where(fn (Builder $scope) => $scope->where('is_private', false)->orWhere('created_by', $user->id));
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** Whoever added it, or an administrator. */
    public function editableBy(User $user): bool
    {
        return (int) $this->created_by === $user->id || $user->isAdmin();
    }

    /**
     * A web address as people type it, made openable: "homedepot.com" becomes https://homedepot.com.
     * Null when it isn't a web address, so other schemes such as javascript: never reach a page.
     */
    public static function address(?string $value): ?string
    {
        $value = trim((string) $value);
        if (preg_match('/^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([\/?#]\S*)?$/i', $value) === 1) {
            $value = 'https://'.$value;
        }

        return preg_match('/^https?:\/\/[^\s\/?#@]+\.[^\s@]+$/i', $value) === 1 && filter_var($value, FILTER_VALIDATE_URL) && strlen($value) <= 2048 ? $value : null;
    }

    /** @return array<string, mixed> */
    public function present(User $user): array
    {
        return [
            'id' => $this->id, 'title' => $this->title, 'url' => $this->url, 'group' => $this->group_name,
            'phone' => $this->phone, 'email' => $this->email, 'notes' => $this->notes, 'tags' => $this->tags ?? [],
            'is_private' => $this->is_private, 'added_by' => $this->creator?->name, 'is_mine' => (int) $this->created_by === $user->id,
            'can_edit' => $this->editableBy($user),
        ];
    }
}
