<?php

namespace App\Models;

use App\Enums\UserRole;
use Database\Factories\CustomerAccountFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['name'])]
class CustomerAccount extends Model
{
    /** @use HasFactory<CustomerAccountFactory> */
    use HasFactory;

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['disabled_at' => 'datetime'];
    }

    public function groups(): BelongsToMany
    {
        return $this->belongsToMany(CustomerGroup::class, 'customer_group_members')->orderBy('name');
    }

    /** People at the customer who can sign in to the portal. */
    public function contacts(): HasMany
    {
        return $this->hasMany(User::class)->where('role', UserRole::Customer)->whereNull('disabled_at')->orderBy('name')->orderBy('id');
    }

    /** The person to call first: the chosen one, or else the first contact. */
    public function primaryContact(): ?User
    {
        return $this->contacts->firstWhere('id', $this->primary_contact_id) ?? $this->contacts->sortBy('id')->first();
    }

    /** Contacts of an account that was turned off can't sign in, whatever their own setting. */
    public function setActive(bool $active): void
    {
        $this->forceFill(['disabled_at' => $active ? null : ($this->disabled_at ?? now())])->save();
        if (! $active) {
            $this->contacts()->get()->each(fn (User $contact) => $contact->tokens()->delete());
        }
    }

    /** Account managers: the staff responsible for this customer (legacy "customer admins"). */
    public function managers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'customer_managers')->withPivot('assigned_at')->orderBy('name');
    }

    /**
     * The account's language for printed documents: Spanish when more of its contacts chose Spanish
     * than English (the old CRM kept one language per customer, which the import gave every contact).
     */
    public static function languageOf(?int $accountId): string
    {
        if ($accountId === null) {
            return 'en';
        }
        $counts = User::query()->where('customer_account_id', $accountId)->where('role', 'customer')->whereNull('disabled_at')
            ->selectRaw('locale, count(*) as total')->groupBy('locale')->pluck('total', 'locale');

        return (int) ($counts['es'] ?? 0) > (int) ($counts['en'] ?? 0) ? 'es' : 'en';
    }
}
