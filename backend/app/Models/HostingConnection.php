<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;

#[Fillable(['id', 'origin', 'username', 'token'])]
#[Hidden(['token'])]
class HostingConnection extends Model
{
    public const CPANEL = 1;

    public $incrementing = false;

    protected function casts(): array
    {
        return ['token' => 'encrypted'];
    }
}
