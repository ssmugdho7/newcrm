<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** One workspace-wide setting, stored as JSON under its key. */
class CrmSetting extends Model
{
    protected $fillable = ['key', 'value'];

    protected function casts(): array
    {
        return ['value' => 'array'];
    }

    public static function read(string $key, mixed $default = null): mixed
    {
        return self::query()->where('key', $key)->first()?->value ?? $default;
    }

    public static function write(string $key, mixed $value, ?int $userId): void
    {
        $setting = self::query()->firstOrNew(['key' => $key]);
        $setting->value = $value;
        $setting->updated_by = $userId;
        $setting->save();
    }
}
