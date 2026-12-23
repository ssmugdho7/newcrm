<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/** A checklist item the team uses again and again, offered on every task. */
#[Fillable(['body', 'created_by'])]
class ChecklistTemplate extends Model {}
