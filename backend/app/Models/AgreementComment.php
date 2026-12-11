<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A comment on a contract or proposal, by staff or by the customer. */
class AgreementComment extends Model
{
    protected $fillable = ['body'];

    protected function casts(): array
    {
        return ['from_customer' => 'boolean'];
    }

    public function agreement(): BelongsTo
    {
        return $this->belongsTo(Agreement::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return array<string, mixed> */
    public function present(?User $viewer = null): array
    {
        return [
            'id' => $this->id,
            'body' => $this->body,
            'author' => $this->user?->name ?? $this->author_name ?? ($this->from_customer ? 'Customer' : 'Staff'),
            'from_customer' => $this->from_customer,
            'created_at' => $this->created_at?->toISOString(),
            'can_delete' => $viewer !== null && $viewer->isStaff() && ($viewer->id === $this->user_id || $viewer->role->value === 'admin'),
        ];
    }
}
