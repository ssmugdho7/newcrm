<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A saved reply staff insert into a ticket answer and then adjust. Plain text, like ticket replies. */
class SupportPredefinedReply extends Model
{
    protected $fillable = ['name', 'message', 'created_by', 'updated_by'];
}
