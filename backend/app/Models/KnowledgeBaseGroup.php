<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A knowledge base group (category). Hidden groups hide all their articles from customers. */
class KnowledgeBaseGroup extends Model
{
    protected $fillable = ['name', 'slug', 'description', 'color', 'position', 'active'];

    protected function casts(): array
    {
        return ['active' => 'boolean', 'position' => 'integer'];
    }

    public function articles(): HasMany
    {
        return $this->hasMany(KnowledgeBaseArticle::class);
    }
}
