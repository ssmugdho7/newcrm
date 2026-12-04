<?php

namespace App\Models;

use App\Support\HasCrmTrash;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SalesDocument extends Model
{
    use HasCrmTrash;

    public const KINDS = ['estimate', 'invoice'];

    public const STATUSES = ['draft', 'published', 'void'];

    protected function casts(): array
    {
        return [
            'items' => 'array',
            'total_cents' => 'integer',
            'revision' => 'integer',
            'published_at' => 'datetime',
            'voided_at' => 'datetime',
        ];
    }

    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    public function number(): string
    {
        return strtoupper($this->kind === 'estimate' ? 'EST-' : 'INV-').str_pad((string) $this->id, 6, '0', STR_PAD_LEFT);
    }
}
