<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['name'])]
class CustomerGroup extends Model
{
    public function customers(): BelongsToMany
    {
        return $this->belongsToMany(CustomerAccount::class, 'customer_group_members');
    }
}
