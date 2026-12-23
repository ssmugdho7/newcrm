<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name', 'description', 'starts_on', 'due_on', 'status', 'client_visible'])]
class ProjectMilestone extends Model
{
    use HasCrmTrash;

    public const STATUSES = ['planned', 'in_progress', 'completed'];

    protected function casts(): array
    {
        return ['starts_on' => 'date:Y-m-d', 'due_on' => 'date:Y-m-d', 'client_visible' => 'boolean'];
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(Task::class);
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }
}
