<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** One of the company's own expense categories. An expense keeps the key, so a category can be renamed at any time. */
class ExpenseCategory extends Model
{
    protected $fillable = ['name', 'position'];

    /** @return array<string, string> key => name, in the chosen order */
    public static function names(): array
    {
        return self::query()->orderBy('position')->orderBy('id')->pluck('name', 'key')->all();
    }
}
