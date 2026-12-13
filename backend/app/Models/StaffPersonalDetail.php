<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A staff member's date of birth, family and social profiles. Children are encrypted with APP_KEY. */
class StaffPersonalDetail extends Model
{
    public const MARITAL = ['single', 'married', 'partner', 'divorced', 'separated', 'widowed'];

    public const SOCIAL = ['facebook' => 'facebook.com', 'linkedin' => 'linkedin.com', 'instagram' => 'instagram.com'];

    public const MAX_CHILDREN = 12;

    protected $hidden = ['children'];

    protected function casts(): array
    {
        return [
            'birth_date' => 'immutable_date',
            'children' => 'encrypted:array',
            'revision' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** A full https URL on the network's own site, or null when the value isn't one. */
    public static function socialUrl(string $network, ?string $value): ?string
    {
        $value = trim((string) $value);
        if ($value === '') {
            return null;
        }
        $domain = self::SOCIAL[$network];
        if (! str_contains($value, '/') && ! str_contains($value, '.')) {
            // A bare handle, as the legacy CRM often stored it.
            $handle = ltrim($value, '@');
            if (! preg_match('/^[A-Za-z0-9._-]{1,100}$/', $handle)) {
                return null;
            }

            return 'https://www.'.$domain.'/'.($network === 'linkedin' ? 'in/' : '').$handle;
        }
        if (! preg_match('#^https?://#i', $value)) {
            $value = 'https://'.$value;
        }
        $host = strtolower((string) parse_url($value, PHP_URL_HOST));
        if ($host !== $domain && ! str_ends_with($host, '.'.$domain)) {
            return null;
        }

        return preg_replace('#^http://#i', 'https://', $value);
    }
}
