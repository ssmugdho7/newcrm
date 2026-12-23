<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

class RecordTag extends Model
{
    public const UPDATED_AT = null;

    /** Kinds of record that take tags, and the table each lives in. */
    public const RECORDS = [
        'customer' => 'customer_accounts', 'project' => 'projects', 'task' => 'tasks',
        'estimate' => 'sales_documents', 'invoice' => 'sales_documents', 'credit_note' => 'sales_documents',
        'contract' => 'agreements', 'proposal' => 'agreements', 'ticket' => 'support_tickets',
    ];

    public const MAX = 20;

    protected $fillable = ['record_type', 'record_id', 'tag'];

    /** Tags are for staff: the filter does nothing for anyone else, so customers can't probe them. */
    public static function filter(Builder $query, ?User $user, ?string $tag, string $type): Builder
    {
        $tag = trim((string) $tag);
        if ($tag === '' || $user === null || ! $user->isStaff()) {
            return $query;
        }
        $table = $query->getModel()->getTable();

        return $query->whereExists(fn (QueryBuilder $inner) => $inner->from('record_tags')->whereColumn('record_tags.record_id', "{$table}.id")
            ->where('record_tags.tag', $tag)
            ->when(in_array($table, ['sales_documents', 'agreements'], true),
                fn (QueryBuilder $kind) => $kind->whereColumn('record_tags.record_type', "{$table}.kind"),
                fn (QueryBuilder $kind) => $kind->where('record_tags.record_type', $type)));
    }

    /** @return list<string> */
    public static function of(string $type, int $id): array
    {
        return self::query()->where('record_type', $type)->where('record_id', $id)->pluck('tag')
            ->sort(fn (string $a, string $b) => strnatcasecmp($a, $b))->values()->all();
    }

    /** The tags of many records at once. @param list<int> $ids @return array<int, list<string>> */
    public static function namesFor(string $type, array $ids): array
    {
        return self::query()->where('record_type', $type)->whereIn('record_id', $ids)->orderBy('tag')->get(['record_id', 'tag'])
            ->groupBy('record_id')->map(fn ($tags) => $tags->pluck('tag')->all())->all();
    }

    /** Trims, drops empties and repeats (ignoring case) and keeps the first spelling. @return list<string> */
    public static function clean(array $tags): array
    {
        $seen = [];
        foreach ($tags as $tag) {
            $tag = trim(preg_replace('/\s+/u', ' ', (string) $tag) ?? '');
            if ($tag !== '' && ! isset($seen[mb_strtolower($tag)])) {
                $seen[mb_strtolower($tag)] = $tag;
            }
        }

        return array_values($seen);
    }

    /** @param list<string> $tags */
    public static function replace(string $type, int $id, array $tags): void
    {
        DB::transaction(function () use ($type, $id, $tags): void {
            self::query()->where('record_type', $type)->where('record_id', $id)->whereNotIn('tag', $tags)->delete();
            $now = now();
            self::query()->insertOrIgnore(array_map(fn (string $tag) => ['record_type' => $type, 'record_id' => $id, 'tag' => $tag, 'created_at' => $now], $tags));
        });
    }
}
