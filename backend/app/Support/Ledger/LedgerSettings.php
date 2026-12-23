<?php

namespace App\Support\Ledger;

use App\Models\CrmSetting;
use App\Models\ExpenseCategory;
use App\Models\LedgerAccount;
use App\Models\SalesPayment;
use Carbon\CarbonImmutable;
use DateTimeInterface;

/**
 * How records post to the ledger: which kinds post automatically, which accounts they use, and
 * the default basis and financial year for reports. Stored as one workspace setting. An account
 * that is not chosen, or that no longer exists, falls back to a built-in account, created the
 * first time it is needed.
 */
final class LedgerSettings
{
    public const KEY = 'ledger';

    public const AUTO = ['invoice', 'credit_note', 'payment', 'expense'];

    public const BASES = ['accrual', 'cash'];

    /** Account roles used by automatic posting => the built-in account each falls back to. */
    public const ROLES = [
        'receivable' => 'receivable',
        'sales' => 'sales',
        'discounts' => 'discounts',
        'sales_tax' => 'sales_tax',
        'deposit' => 'cash',
        'expense' => 'uncategorised_expense',
        'paid_from' => 'cash',
    ];

    /** @var array<string, array{name: string, type: string, detail: string}> */
    public const SYSTEM_ACCOUNTS = [
        'receivable' => ['name' => 'Accounts receivable', 'type' => 'accounts_receivable', 'detail' => 'Accounts Receivable (A/R)'],
        'sales' => ['name' => 'Sales', 'type' => 'income', 'detail' => 'Sales of Product Income'],
        'discounts' => ['name' => 'Discounts given', 'type' => 'income', 'detail' => 'Discounts/Refunds Given'],
        'sales_tax' => ['name' => 'Sales tax payable', 'type' => 'current_liabilities', 'detail' => 'Sales and service tax payable'],
        'cash' => ['name' => 'Cash and cash equivalents', 'type' => 'cash', 'detail' => 'Cash and cash equivalents'],
        'uncategorised_expense' => ['name' => 'Uncategorised expense', 'type' => 'expenses', 'detail' => 'Other Miscellaneous Service Cost'],
    ];

    /**
     * @return array{basis: string, year_start_month: int, auto: array<string, bool>, accounts: array<string, ?int>, payment_methods: array<string, ?int>, expense_categories: array<string, ?int>}
     */
    public static function current(): array
    {
        return self::normalize((array) CrmSetting::read(self::KEY, []));
    }

    /** @param array<string, mixed> $raw */
    public static function normalize(array $raw): array
    {
        $id = fn (mixed $value): ?int => is_numeric($value) && (int) $value > 0 ? (int) $value : null;
        $methods = array_values(array_diff(SalesPayment::METHODS, [SalesPayment::CREDIT]));

        return [
            'basis' => in_array($raw['basis'] ?? null, self::BASES, true) ? $raw['basis'] : 'accrual',
            'year_start_month' => min(12, max(1, (int) ($raw['year_start_month'] ?? 1))),
            'auto' => collect(self::AUTO)->mapWithKeys(fn (string $kind): array => [$kind => (bool) ($raw['auto'][$kind] ?? true)])->all(),
            'accounts' => collect(array_keys(self::ROLES))->mapWithKeys(fn (string $role): array => [$role => $id($raw['accounts'][$role] ?? null)])->all(),
            'payment_methods' => collect($methods)->mapWithKeys(fn (string $method): array => [$method => $id($raw['payment_methods'][$method] ?? null)])->all(),
            'expense_categories' => collect(array_keys(ExpenseCategory::names()))->mapWithKeys(fn (string $category): array => [$category => $id($raw['expense_categories'][$category] ?? null)])->all(),
        ];
    }

    /** @param array<string, mixed> $settings */
    public static function save(array $settings, ?int $userId): void
    {
        CrmSetting::write(self::KEY, self::normalize($settings), $userId);
    }

    /** The account a role posts to: the chosen one if it still exists, else the built-in one. */
    public static function account(string $role): int
    {
        $chosen = self::current()['accounts'][$role] ?? null;

        return self::existing($chosen) ?? self::system(self::ROLES[$role]);
    }

    public static function depositFor(?string $method): int
    {
        return self::existing(self::current()['payment_methods'][$method] ?? null) ?? self::account('deposit');
    }

    public static function expenseFor(?string $category): int
    {
        return self::existing(self::current()['expense_categories'][$category] ?? null) ?? self::account('expense');
    }

    private static function existing(?int $id): ?int
    {
        if ($id === null) {
            return null;
        }

        return LedgerAccount::query()->whereKey($id)->exists() ? $id : null;
    }

    /** The built-in account for a key, created on first use. */
    public static function system(string $key): int
    {
        $account = LedgerAccount::query()->where('system_key', $key)->first();
        if ($account === null) {
            $spec = self::SYSTEM_ACCOUNTS[$key];
            $account = LedgerAccount::query()->create(['name' => $spec['name'], 'type' => $spec['type'], 'detail_type' => $spec['detail'], 'system_key' => $key, 'active' => true]);
        }

        return $account->id;
    }

    /** Makes sure every built-in account exists, so a new chart starts with the basics. */
    public static function ensureSystemAccounts(): void
    {
        foreach (array_keys(self::SYSTEM_ACCOUNTS) as $key) {
            self::system($key);
        }
    }

    /** The first month of the financial year that contains the date. */
    public static function yearStart(DateTimeInterface $date): CarbonImmutable
    {
        $day = CarbonImmutable::instance($date)->startOfDay();
        $month = self::current()['year_start_month'];
        $start = $day->setDate($day->year, $month, 1);

        return $start->gt($day) ? $start->subYear() : $start;
    }
}
