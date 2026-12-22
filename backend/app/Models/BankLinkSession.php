<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A bank sign-in started on Plaid's page, kept until its result is picked up. */
class BankLinkSession extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['link_token'];

    protected function casts(): array
    {
        return ['link_token' => 'encrypted', 'expires_at' => 'immutable_datetime'];
    }
}
