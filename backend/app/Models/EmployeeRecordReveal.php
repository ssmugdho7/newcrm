<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EmployeeRecordReveal extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['employee_record_id', 'viewer_id', 'field'];

    public function viewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'viewer_id');
    }
}
