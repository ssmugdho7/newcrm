<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** One bank sign-in made through Plaid. Its access token is encrypted and never leaves the server. */
class BankConnection extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['access_token', 'cursor', 'loop_cursor'];

    protected function casts(): array
    {
        return ['access_token' => 'encrypted', 'synced_at' => 'immutable_datetime'];
    }

    public function feeds(): HasMany
    {
        return $this->hasMany(BankFeed::class);
    }
}
