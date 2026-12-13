<?php

namespace App\Support\Ledger;

/**
 * Account types and their detail types, the same sixteen types the legacy accounting module used
 * (its type ids are kept for the import). Each type belongs to one group, which decides where the
 * account appears in reports and whether a debit raises or lowers its balance.
 */
final class AccountTypes
{
    public const GROUPS = ['asset' => 'Assets', 'liability' => 'Liabilities', 'equity' => 'Equity', 'income' => 'Income', 'expense' => 'Expenses'];

    /** @var array<string, array{label: string, group: string, legacy: int}> */
    public const TYPES = [
        'accounts_receivable' => ['label' => 'Accounts receivable (A/R)', 'group' => 'asset', 'legacy' => 1],
        'current_assets' => ['label' => 'Current assets', 'group' => 'asset', 'legacy' => 2],
        'cash' => ['label' => 'Cash and cash equivalents', 'group' => 'asset', 'legacy' => 3],
        'bank' => ['label' => 'Bank', 'group' => 'asset', 'legacy' => 16],
        'fixed_assets' => ['label' => 'Fixed assets', 'group' => 'asset', 'legacy' => 4],
        'non_current_assets' => ['label' => 'Non-current assets', 'group' => 'asset', 'legacy' => 5],
        'accounts_payable' => ['label' => 'Accounts payable (A/P)', 'group' => 'liability', 'legacy' => 6],
        'credit_card' => ['label' => 'Credit card', 'group' => 'liability', 'legacy' => 7],
        'current_liabilities' => ['label' => 'Current liabilities', 'group' => 'liability', 'legacy' => 8],
        'non_current_liabilities' => ['label' => 'Non-current liabilities', 'group' => 'liability', 'legacy' => 9],
        'equity' => ['label' => "Owner's equity", 'group' => 'equity', 'legacy' => 10],
        'income' => ['label' => 'Income', 'group' => 'income', 'legacy' => 11],
        'other_income' => ['label' => 'Other income', 'group' => 'income', 'legacy' => 12],
        'cost_of_sales' => ['label' => 'Cost of sales', 'group' => 'expense', 'legacy' => 13],
        'expenses' => ['label' => 'Expenses', 'group' => 'expense', 'legacy' => 14],
        'other_expense' => ['label' => 'Other expense', 'group' => 'expense', 'legacy' => 15],
    ];

    /** Suggested detail types for each type, the legacy module's list. An account may also leave its detail type blank. */
    public const DETAILS = [
        'accounts_receivable' => ['Accounts Receivable (A/R)'],
        'current_assets' => ['Allowance for bad debts', 'Assets available for sale', 'Development Costs', 'Employee Cash Advances', 'Inventory', 'Investments - Other', 'Loans To Officers', 'Loans To Others', 'Loans To Shareholders', 'Other current assets', 'Prepaid Expenses', 'Retainage', 'Undeposited Funds'],
        'cash' => ['Cash and cash equivalents', 'Cash on hand', 'Client trust account', 'Money Market', 'Rents Held in Trust', 'Savings'],
        'bank' => ['Bank'],
        'fixed_assets' => ['Accumulated depletion', 'Accumulated depreciation on property, plant and equipment', 'Buildings', 'Depletable Assets', 'Furniture and Fixtures', 'Land', 'Leasehold Improvements', 'Machinery and equipment', 'Other fixed assets', 'Vehicles'],
        'non_current_assets' => ['Accumulated amortisation of non-current assets', 'Assets held for sale', 'Deferred tax', 'Goodwill', 'Intangible Assets', 'Lease Buyout', 'Licences', 'Long-term investments', 'Organisational Costs', 'Other non-current assets', 'Security Deposits'],
        'accounts_payable' => ['Accounts Payable (A/P)'],
        'credit_card' => ['Credit Card'],
        'current_liabilities' => ['Accrued liabilities', 'Client Trust Accounts - Liabilities', 'Current Tax Liability', 'Current portion of obligations under finance leases', 'Dividends payable', 'Income tax payable', 'Insurance payable', 'Line of Credit', 'Loan Payable', 'Other current liabilities', 'Payroll Clearing', 'Payroll liabilities', 'Prepaid Expenses Payable', 'Rents in trust - Liability', 'Sales and service tax payable'],
        'non_current_liabilities' => ['Accrued holiday payable', 'Accrued non-current liabilities', 'Liabilities related to assets held for sale', 'Long-term debt', 'Notes Payable', 'Other non-current liabilities', 'Shareholder Notes Payable'],
        'equity' => ['Accumulated adjustment', 'Dividend disbursed', 'Equity in earnings of subsidiaries', 'Opening Balance Equity', 'Ordinary shares', 'Other comprehensive income', 'Owner\'s Equity', 'Paid-in capital or surplus', 'Partner Contributions', 'Partner Distributions', 'Partner\'s Equity', 'Preferred shares', 'Retained Earnings', 'Share capital', 'Treasury Shares'],
        'income' => ['Discounts/Refunds Given', 'Non-Profit Income', 'Other Primary Income', 'Revenue - General', 'Sales - retail', 'Sales - wholesale', 'Sales of Product Income', 'Service/Fee Income', 'Unapplied Cash Payment Income'],
        'other_income' => ['Dividend income', 'Interest earned', 'Loss on disposal of assets', 'Other Investment Income', 'Other Miscellaneous Income', 'Other operating income', 'Tax-Exempt Interest', 'Unrealised loss on securities, net of tax'],
        'cost_of_sales' => ['Cost of labour - COS', 'Equipment rental - COS', 'Freight and delivery - COS', 'Other costs of sales - COS', 'Supplies and materials - COS'],
        'expenses' => ['Advertising/Promotional', 'Amortisation expense', 'Auto', 'Bad debts', 'Bank charges', 'Charitable Contributions', 'Commissions and fees', 'Cost of Labour', 'Dues and Subscriptions', 'Equipment rental', 'Finance costs', 'Income tax expense', 'Insurance', 'Interest paid', 'Legal and professional fees', 'Loss on discontinued operations, net of tax', 'Management compensation', 'Meals and entertainment', 'Office/General Administrative Expenses', 'Other Miscellaneous Service Cost', 'Other selling expenses', 'Payroll Expenses', 'Rent or Lease of Buildings', 'Repair and maintenance', 'Shipping and delivery expense', 'Supplies and materials', 'Taxes Paid', 'Travel expenses - general and admin expenses', 'Travel expenses - selling expense', 'Unapplied Cash Bill Payment Expense', 'Utilities'],
        'other_expense' => ['Amortisation', 'Depreciation', 'Exchange Gain or Loss', 'Other Expense', 'Penalties and settlements'],
    ];

    /** @return list<string> */
    public static function keys(): array
    {
        return array_keys(self::TYPES);
    }

    public static function group(string $type): string
    {
        return self::TYPES[$type]['group'] ?? 'asset';
    }

    /** Assets and expenses grow with debits; liabilities, equity and income grow with credits. */
    public static function debitNormal(string $type): bool
    {
        return in_array(self::group($type), ['asset', 'expense'], true);
    }

    /** @return list<string> */
    public static function typesIn(string ...$groups): array
    {
        return array_keys(array_filter(self::TYPES, fn (array $type): bool => in_array($type['group'], $groups, true)));
    }

    /** @return list<array{key: string, label: string, group: string, details: list<string>}> */
    public static function catalog(): array
    {
        return array_map(fn (string $key): array => ['key' => $key, 'label' => self::TYPES[$key]['label'], 'group' => self::TYPES[$key]['group'], 'details' => self::DETAILS[$key]], self::keys());
    }
}
