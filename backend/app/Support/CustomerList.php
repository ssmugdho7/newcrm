<?php

namespace App\Support;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\CustomerAccount;
use App\Models\Project;
use App\Models\SalesDocument;
use App\Models\SupportTicket;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\Rule;

/** The filters, sorting and money of the Customers page, shared by the list, its counters and its CSV file. */
final class CustomerList
{
    /** The legacy buttons over the list. "vip" are the customers billed $25,000 or more. */
    public const STATES = ['active', 'inactive', 'home', 'business', 'past_due', 'vip'];

    public const VIP_CENTS = 2_500_000;

    /** What a customer has or lacks. The sales ones need sales.view. */
    public const HAS = ['project', 'active_project', 'no_project', 'ticket', 'estimate', 'open_estimate', 'invoice', 'unpaid_invoice', 'proposal', 'contract', 'no_contact'];

    private const SALES = ['past_due', 'vip', 'estimate', 'open_estimate', 'invoice', 'unpaid_invoice', 'proposal', 'contract', 'balance', 'billed'];

    public const SORTS = ['number', 'name', 'phone', 'created_at', 'balance', 'billed'];

    public const KINDS = ['home', 'business'];

    /** @return array<string, mixed> */
    public static function rules(): array
    {
        return [
            'q' => ['nullable', 'string', 'max:100'],
            'tag' => ['nullable', 'string', 'max:40'],
            'group' => ['nullable', 'integer'],
            'manager' => ['nullable', 'integer'],
            'state' => ['nullable', Rule::in(self::STATES)],
            'has' => ['nullable', Rule::in(self::HAS)],
            // Part of either address: a street, city, state or ZIP code.
            'place' => ['nullable', 'string', 'max:100'],
            'created_from' => ['nullable', 'date_format:Y-m-d'],
            'created_to' => ['nullable', 'date_format:Y-m-d'],
            'sort' => ['nullable', Rule::in(self::SORTS)],
            'direction' => ['nullable', Rule::in(['asc', 'desc'])],
        ];
    }

    /**
     * @param  Builder<CustomerAccount>  $query
     * @param  array<string, mixed>  $input
     */
    public static function apply(Builder $query, array $input, User $viewer): void
    {
        foreach (['state', 'has', 'sort'] as $name) {
            abort_if(in_array($input[$name] ?? null, self::SALES, true) && ! $viewer->hasPermission(Permissions::SALES_VIEW), 403);
        }
        if (filled($input['q'] ?? null)) {
            $match = '%'.$input['q'].'%';
            // People often remember the person or the street rather than the company.
            $query->where(fn (Builder $any) => $any->whereLike('name', $match)->orWhereLike('phone', $match)
                ->orWhereLike('billing_address', $match)->orWhereLike('service_address', $match)
                ->orWhereHas('contacts', fn (Builder $contact) => $contact->where(fn (Builder $one) => $one
                    ->whereLike('name', $match)->orWhereLike('email', $match)->orWhereLike('contact_phone', $match))));
        }
        if (filled($input['place'] ?? null)) {
            $place = '%'.$input['place'].'%';
            $query->where(fn (Builder $any) => $any->whereLike('billing_address', $place)->orWhereLike('service_address', $place));
        }
        foreach (['group' => 'groups', 'manager' => 'managers'] as $name => $relation) {
            if (filled($input[$name] ?? null)) {
                $query->whereHas($relation, fn (Builder $one) => $one->whereKey($input[$name]));
            }
        }
        // A day on the list is a New York day.
        if (isset($input['created_from'])) {
            $query->where('customer_accounts.created_at', '>=', BusinessDay::startOf($input['created_from']));
        }
        if (isset($input['created_to'])) {
            $query->where('customer_accounts.created_at', '<', BusinessDay::startOf($input['created_to'])->addDay());
        }
        if (filled($input['state'] ?? null)) {
            self::state($query, $input['state']);
        }
        if (filled($input['has'] ?? null)) {
            self::has($query, $input['has']);
        }
    }

    /** @param Builder<CustomerAccount> $query */
    public static function state(Builder $query, string $state): void
    {
        match ($state) {
            'active' => $query->whereNull('disabled_at'),
            'inactive' => $query->whereNotNull('disabled_at'),
            'home', 'business' => $query->where('kind', $state)->whereNull('disabled_at'),
            'past_due' => $query->whereIn('customer_accounts.id', SalesDocument::query()->receivable()->where('due_date', '<', BusinessDay::date())->select('customer_account_id')),
            'vip' => $query->whereIn('customer_accounts.id', SalesDocument::query()->where('kind', 'invoice')->where('status', 'published')
                ->select('customer_account_id')->groupBy('customer_account_id')->havingRaw('sum(total_cents) >= ?', [self::VIP_CENTS])),
        };
    }

    /** @param Builder<CustomerAccount> $query */
    private static function has(Builder $query, string $what): void
    {
        $ids = match ($what) {
            'project', 'no_project' => Project::query(),
            'active_project' => Project::query()->whereNotIn('status', Project::CLOSED),
            'ticket' => SupportTicket::query(),
            'estimate', 'invoice' => SalesDocument::query()->where('kind', $what),
            'open_estimate' => SalesDocument::query()->where('kind', 'estimate')->where('status', 'published')->whereNull('answer')->whereDoesntHave('convertedInvoice'),
            'unpaid_invoice' => SalesDocument::query()->receivable(),
            'proposal', 'contract' => Agreement::query()->where('kind', $what),
            'no_contact' => User::query()->where('role', UserRole::Customer)->whereNull('disabled_at'),
        };
        $query->whereIn('customer_accounts.id', $ids->whereNotNull('customer_account_id')->select('customer_account_id'), 'and', str_starts_with($what, 'no_'));
    }

    /** What each customer was invoiced and still owes, as "billed_cents" and "balance_cents". */
    public static function withMoney(Builder $query): void
    {
        $invoices = fn (string $sum) => SalesDocument::query()->selectRaw("coalesce(sum({$sum}), 0)")->where('kind', 'invoice')->where('status', 'published')
            ->whereColumn('sales_documents.customer_account_id', 'customer_accounts.id');
        $query->addSelect(['billed_cents' => $invoices('total_cents'), 'balance_cents' => $invoices('case when paid_cents < total_cents then total_cents - paid_cents else 0 end')]);
    }

    /**
     * @param  Builder<CustomerAccount>  $query
     * @param  array<string, mixed>  $input
     */
    public static function sort(Builder $query, array $input): void
    {
        $sort = $input['sort'] ?? 'name';
        $direction = $input['direction'] ?? 'asc';
        match ($sort) {
            'number' => null,
            'balance', 'billed' => $query->orderBy($sort.'_cents', $direction),
            // Customers without a phone go last either way.
            'phone' => $query->orderByRaw('phone is null')->orderBy('phone', $direction),
            default => $query->orderBy($sort, $direction),
        };
        $query->orderBy('customer_accounts.id', $sort === 'number' ? $direction : 'asc');
    }
}
