<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** The booking page's settings. A single row (id 1); the page stays off until an admin turns it on. */
class BookingPageSettings extends Model
{
    public const SINGLETON_ID = 1;

    public $incrementing = false;

    protected $fillable = ['is_enabled', 'intro', 'days_ahead', 'min_notice_hours', 'blocked_days'];

    protected $attributes = ['is_enabled' => false, 'days_ahead' => 60, 'min_notice_hours' => 2];

    protected function casts(): array
    {
        return ['is_enabled' => 'boolean', 'days_ahead' => 'integer', 'min_notice_hours' => 'integer', 'blocked_days' => 'array'];
    }

    public static function current(): self
    {
        return self::query()->find(self::SINGLETON_ID) ?? tap(new self, fn (self $settings) => $settings->id = self::SINGLETON_ID);
    }

    /** @return array<string, mixed> */
    public function present(): array
    {
        return [
            'is_enabled' => (bool) $this->is_enabled,
            'intro' => $this->intro,
            'days_ahead' => (int) $this->days_ahead,
            'min_notice_hours' => (int) $this->min_notice_hours,
            'blocked_days' => array_values($this->blocked_days ?? []),
        ];
    }
}
