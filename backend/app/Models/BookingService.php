<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

/** A service customers can book on the public booking page, with the staff who offer it. */
class BookingService extends Model
{
    protected $fillable = ['name', 'description', 'duration_minutes', 'buffer_before', 'buffer_after', 'price_cents', 'is_active', 'sort_order'];

    protected function casts(): array
    {
        return ['is_active' => 'boolean', 'duration_minutes' => 'integer', 'buffer_before' => 'integer',
            'buffer_after' => 'integer', 'price_cents' => 'integer', 'sort_order' => 'integer'];
    }

    public function staff(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'booking_service_staff');
    }

    /** Staff who can be booked for it now: active staff accounts only. */
    public function bookableStaff(): BelongsToMany
    {
        return $this->staff()->whereIn('role', ['admin', 'staff'])->whereNull('disabled_at');
    }
}
