<?php

namespace App\Models;

use App\Enums\UserRole;
use App\Support\Permissions;
use App\Support\PortalPermissions;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Translation\HasLocalePreference;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Str;
use Laravel\Sanctum\HasApiTokens;

#[Fillable(['name', 'email', 'password'])]
#[Hidden(['password', 'remember_token', 'dashboard_layout', 'world_clocks', 'legacy_password_hash', 'two_factor_secret', 'two_factor_recovery_codes', 'google_sub'])]
class User extends Authenticatable implements HasLocalePreference
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, Notifiable;

    /** Languages a person can choose for their screens: English and Spanish. */
    public const LOCALES = ['en', 'es'];

    /** Emails and other notifications go out in the language of the person's screens. */
    public function preferredLocale(): string
    {
        return $this->locale === 'es' ? 'es' : 'en';
    }

    /**
     * The language for an email to an address that may belong to someone with an account: theirs, or English.
     * Pass it to ->locale() when notifying a bare address, so the language of whoever pressed Send isn't used.
     */
    public static function languageOfEmail(?string $email): string
    {
        return blank($email) ? 'en' : (self::query()->where('email', Str::lower(trim((string) $email)))->first()?->preferredLocale() ?? 'en');
    }

    protected static function booted(): void
    {
        // Any new password (reset, profile change, staff edit) retires the imported legacy hash.
        static::saving(function (User $user): void {
            if ($user->isDirty('password') && ! $user->isDirty('legacy_password_hash')) {
                $user->legacy_password_hash = null;
            }
        });
    }

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'role' => UserRole::class,
            'disabled_at' => 'datetime',
            'permissions' => 'array',
            'dashboard_layout' => 'array',
            'world_clocks' => 'array',
            'portal_permissions' => 'array',
            'email_notifications' => 'boolean',
            'two_factor_secret' => 'encrypted',
            'two_factor_recovery_codes' => 'encrypted:array',
            'two_factor_confirmed_at' => 'datetime',
            'last_login_at' => 'datetime',
        ];
    }

    public function isAdmin(): bool
    {
        return $this->role === UserRole::Admin;
    }

    /** Two-step sign-in is on once the person has confirmed a code from their authenticator app. */
    public function hasTwoFactor(): bool
    {
        return $this->two_factor_confirmed_at !== null && $this->two_factor_secret !== null;
    }

    public function isDisabled(): bool
    {
        return $this->disabled_at !== null
            || ($this->role === UserRole::Customer && ($this->portal_access_disabled_at !== null || $this->customerAccount?->disabled_at !== null));
    }

    /** The customer a portal contact belongs to. */
    public function customerAccount(): BelongsTo
    {
        return $this->belongsTo(CustomerAccount::class);
    }

    /** Administrators hold every grant; other staff hold what an administrator gave them; customers hold none. */
    public function hasPermission(string $permission): bool
    {
        if ($this->isAdmin()) {
            return true;
        }

        if ($this->role !== UserRole::Staff) {
            return false;
        }
        $grants = $this->permissions ?? [];

        return in_array($permission, $grants, true)
            || (isset(Permissions::IMPLIED_BY[$permission]) && in_array(Permissions::IMPLIED_BY[$permission], $grants, true));
    }

    /** @return list<string> */
    public function effectivePermissions(): array
    {
        return array_values(array_filter(Permissions::keys(), fn (string $key): bool => $this->hasPermission($key)));
    }

    /** A customer contact's own portal right (invoices, estimates, support, projects, ...). */
    public function hasPortalPermission(string $permission): bool
    {
        return $this->role === UserRole::Customer
            && $this->customer_account_id !== null
            && in_array($permission, $this->portal_permissions ?? [], true);
    }

    /** @return list<string> */
    public function effectivePortalPermissions(): array
    {
        return $this->role === UserRole::Customer ? PortalPermissions::normalize($this->portal_permissions) : [];
    }

    public function employeeRecord(): HasOne
    {
        return $this->hasOne(EmployeeRecord::class);
    }

    public function staffPersonalDetail(): HasOne
    {
        return $this->hasOne(StaffPersonalDetail::class);
    }

    public function isStaff(): bool
    {
        return in_array($this->role, [UserRole::Admin, UserRole::Staff], true);
    }
}
