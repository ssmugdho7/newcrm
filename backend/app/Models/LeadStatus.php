<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/** An editable lead stage. "won" and "lost" are system stages that cannot be removed. */
#[Fillable(['key', 'name', 'color', 'position', 'outcome'])]
class LeadStatus extends Model
{
    public const OUTCOMES = ['open', 'won', 'lost'];

    public const SYSTEM_KEYS = ['won', 'lost'];

    /**
     * The status keys that end a lead in this way, such as an imported "Customer" stage that counts as won.
     *
     * @return list<string>
     */
    public static function keysFor(string ...$outcomes): array
    {
        $keys = self::query()->whereIn('outcome', $outcomes)->pluck('key')->all();

        // The system stages always count, even before the statuses table is filled in.
        return array_values(array_unique([...array_intersect(self::SYSTEM_KEYS, $outcomes), ...$keys]));
    }
}
