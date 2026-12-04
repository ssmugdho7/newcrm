<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ModuleInstallation extends Model
{
    protected $primaryKey = 'module_key';

    protected $keyType = 'string';

    public $incrementing = false;

    protected function casts(): array
    {
        return [
            'settings' => 'array',
            'installed_at' => 'datetime',
        ];
    }
}
