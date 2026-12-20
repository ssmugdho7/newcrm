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

    public function groups(): BelongsToMany
    {
        return $this->belongsToMany(CustomerGroup::class, 'customer_group_members')->orderBy('name');
    }

    /** People at the customer who can sign in to the portal. */
    public function contacts(): HasMany
    {
        return $this->hasMany(User::class)->where('role', UserRole::Customer)->whereNull('disabled_at')->orderBy('name')->orderBy('id');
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
