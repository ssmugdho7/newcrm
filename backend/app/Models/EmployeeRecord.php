<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** A staff member's employment and pay details. Sensitive fields are encrypted with APP_KEY. */
class EmployeeRecord extends Model
{
    public const TYPES = ['employee', 'contractor'];

    public const PAY_TYPES = ['hourly', 'salary'];

    /** Fields shown masked; the full value needs an audited reveal. */
    public const SECRET = ['tax_id', 'bank_routing', 'bank_account'];

    protected $hidden = ['tax_id', 'bank_routing', 'bank_account', 'address', 'bank_name'];

    protected function casts(): array
    {
        return [
            'pay_rate_cents' => 'integer',
            'revision' => 'integer',
            'start_date' => 'immutable_date',
            'end_date' => 'immutable_date',
            'address' => 'encrypted',
            'tax_id' => 'encrypted',
            'bank_name' => 'encrypted',
            'bank_routing' => 'encrypted',
            'bank_account' => 'encrypted',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function reveals(): HasMany
    {
        return $this->hasMany(EmployeeRecordReveal::class);
    }

    public static function mask(?string $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        $digits = preg_replace('/\W/', '', $value) ?? '';

        return '•••• '.(strlen($digits) > 4 ? substr($digits, -4) : '');
    }
}
