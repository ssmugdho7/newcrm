<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A change to a project's scope and price, approved by the customer. */
class ProjectChangeOrder extends Model
{
    protected $fillable = ['number', 'title', 'description', 'amount_cents', 'schedule_days', 'status', 'approval_reference', 'approved_at'];

    public const STATUSES = ['draft' => 'Draft', 'approved' => 'Approved', 'void' => 'Void'];

    protected function casts(): array
    {
        return ['amount_cents' => 'integer', 'schedule_days' => 'integer', 'approved_at' => 'datetime', 'revision' => 'integer', 'number' => 'integer'];
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function label(): string
    {
        return 'CO-'.str_pad((string) $this->number, 3, '0', STR_PAD_LEFT);
    }
}
