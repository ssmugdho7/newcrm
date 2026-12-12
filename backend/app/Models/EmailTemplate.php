<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** An administrator's wording for one customer email. See App\Support\EmailTemplates for the defaults. */
class EmailTemplate extends Model
{
    protected $fillable = ['key', 'subject', 'body'];
}
