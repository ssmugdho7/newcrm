<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Who looked at a sensitive custom field value, and when. */
class CustomFieldReveal extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['custom_field_id', 'record_id', 'viewer_id'];
}
