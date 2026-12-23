<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** What a ticket is about, such as "Warranty" or "Billing". */
#[Fillable(['name'])]
class SupportService extends Model
{
    /** @return HasMany<SupportTicket, $this> */
    public function tickets(): HasMany
    {
        return $this->hasMany(SupportTicket::class);
    }
}
