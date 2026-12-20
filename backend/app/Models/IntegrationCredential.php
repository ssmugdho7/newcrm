<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One outside service's keys, saved from the Add-ons page. The values are encrypted with APP_KEY and never sent back to the browser. */
class IntegrationCredential extends Model
{
    protected $fillable = ['provider', 'values', 'updated_by'];

    protected $hidden = ['values'];

    protected function casts(): array
    {
        return ['values' => 'encrypted:array'];
    }

    public function editor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
