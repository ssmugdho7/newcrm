<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

trait HasCrmTrash
{
    use SoftDeletes;

    public function deletedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'deleted_by');
    }

    public function moveToTrash(User $actor): void
    {
        $this->forceFill(['deleted_by' => $actor->id])->save();
        $this->delete();
    }

    public function restoreFromTrash(): void
    {
        $this->forceFill(['deleted_by' => null]);
        $this->restore();
    }
}
