<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * A knowledge base article. Its body is HTML cleaned by SafeHtml on every write.
 * Customers and visitors see active, non-staff articles in active groups.
 */
class KnowledgeBaseArticle extends Model
{
    protected $fillable = ['knowledge_base_group_id', 'subject', 'slug', 'body', 'active', 'staff_only', 'position', 'created_by', 'updated_by'];

    protected function casts(): array
    {
        return ['active' => 'boolean', 'staff_only' => 'boolean', 'position' => 'integer', 'views' => 'integer'];
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(KnowledgeBaseGroup::class, 'knowledge_base_group_id');
    }

    /** Articles anyone may read without signing in. */
    public function scopePublished(Builder $query): Builder
    {
        return $query->where('active', true)->where('staff_only', false)
            ->whereHas('group', fn (Builder $group) => $group->where('active', true));
    }

    /** A unique slug for $text in $table, like the legacy CRM's (subject in lowercase with hyphens). */
    public static function uniqueSlug(string $table, string $text, ?int $ignoreId = null, int $max = 191): string
    {
        $base = Str::limit(Str::slug($text), $max - 8, '') ?: 'article';
        $slug = $base;
        for ($n = 2; DB::table($table)->where('slug', $slug)->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))->exists(); $n++) {
            $slug = $base.'-'.$n;
        }

        return $slug;
    }
}
