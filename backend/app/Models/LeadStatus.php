<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/** An editable lead stage. "won" and "lost" are system stages that cannot be removed. */
#[Fillable(['key', 'name', 'color', 'position', 'outcome'])]
class LeadStatus extends Model
{
    public const OUTCOMES = ['open', 'won', 'lost'];

    public const SYSTEM_KEYS = ['won', 'lost'];
}
