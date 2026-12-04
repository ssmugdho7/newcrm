<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AppearanceSetting extends Model
{
    public const SINGLETON_ID = 1;

    public $incrementing = false;

    protected function casts(): array
    {
        return ['theme' => 'array', 'media' => 'array'];
    }
}
