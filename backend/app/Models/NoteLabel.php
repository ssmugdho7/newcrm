<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/** Where a note belongs (kind "source") and what sort of note it is (kind "type"). Administrators add their own. */
class NoteLabel extends Model
{
    protected $fillable = ['kind', 'name', 'key', 'color', 'position', 'active'];

    protected function casts(): array
    {
        return ['active' => 'boolean', 'system' => 'boolean', 'position' => 'integer'];
    }

    /** @return list<string> the keys to choose from, and the one a note already has */
    public static function keys(string $kind, ?string $current = null): array
    {
        return self::query()->where('kind', $kind)->where(fn ($any) => $any->where('active', true)->orWhere('key', (string) $current))->pluck('key')->all();
    }

    /** @return Collection<string, Collection<string, self>> */
    public static function book(): Collection
    {
        return self::query()->orderBy('position')->orderBy('id')->get()->groupBy('kind')->map->keyBy('key');
    }
}
