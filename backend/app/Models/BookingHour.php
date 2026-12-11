<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Opening hours for one weekday (ISO 1 = Monday … 7 = Sunday), for the company (no user) or one staff member. */
class BookingHour extends Model
{
    public $timestamps = false;

    protected $fillable = ['user_id', 'weekday', 'is_open', 'opens_at', 'closes_at'];

    protected function casts(): array
    {
        return ['is_open' => 'boolean', 'weekday' => 'integer', 'user_id' => 'integer'];
    }
}
