<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A price list group, such as Plumbing or Masonry & Concrete Work. */
class SalesItemGroup extends Model
{
    protected $fillable = ['name'];

    public function items(): HasMany
    {
        return $this->hasMany(SalesItem::class);
    }
}
