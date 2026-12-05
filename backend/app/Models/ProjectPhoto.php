<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A job-site photo stored privately under project-photos/. */
class ProjectPhoto extends Model
{
    public const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    protected function casts(): array
    {
        return ['customer_visible' => 'boolean', 'size' => 'integer'];
    }

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    public function task(): BelongsTo
    {
        return $this->belongsTo(Task::class);
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function storagePath(): string
    {
        return 'project-photos/'.$this->blob_id;
    }
}
