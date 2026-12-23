<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A step the company moves its projects through. Its phase is what the rest of the CRM goes by. */
#[Fillable(['name', 'phase', 'color', 'position'])]
class ProjectStatus extends Model
{
    protected function casts(): array
    {
        return ['position' => 'integer'];
    }

    public function projects(): HasMany
    {
        return $this->hasMany(Project::class);
    }
}
