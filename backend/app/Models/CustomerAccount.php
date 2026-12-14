<?php

namespace App\Models;

use Database\Factories\CustomerAccountFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

#[Fillable(['name'])]
class CustomerAccount extends Model
{
    /** @use HasFactory<CustomerAccountFactory> */
    use HasFactory;

    public function groups(): BelongsToMany
    {
        return $this->belongsToMany(CustomerGroup::class, 'customer_group_members')->orderBy('name');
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
