<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A number that replied STOP; texts to it are blocked until it replies START. */
class PhoneOptOut extends Model
{
    protected $fillable = ['phone', 'opted_out_at'];

    protected function casts(): array
    {
        return ['opted_out_at' => 'datetime'];
    }

    public static function blocks(string $phone): bool
    {
        return self::query()->where('phone', $phone)->exists();
    }
}
