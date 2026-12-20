<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** An electric utility a customer can be with (recorded on the analysis). */
class SolarUtility extends Model
{
    protected $fillable = ['name', 'short_name', 'service_area', 'website', 'active'];

    protected function casts(): array
    {
        return ['active' => 'boolean'];
    }
}
