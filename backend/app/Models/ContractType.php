<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A kind of contract, such as "Roofing", for the list, its filter and the two charts (legacy contract types). */
#[Fillable(['name'])]
class ContractType extends Model
{
    public function agreements(): HasMany
    {
        return $this->hasMany(Agreement::class);
    }
}
