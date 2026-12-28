<?php

namespace App\Support\Legacy;

use App\Http\Controllers\Api\V1\LeadCatalogController;
use App\Models\Alarm;
use App\Models\Appointment;
use App\Models\ChatRoom;
use App\Models\ContentImage;
use App\Models\CrmSetting;
use App\Models\CustomerFile;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\DocumentNumberSequence;
use App\Models\LeadForm;
use App\Models\LeadSource;
use App\Models\LeadStatus;
use App\Models\ProjectPermit;
use App\Models\ProjectPhoto;
use App\Models\RecordActivity;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Models\StaffLink;
use App\Models\StaffPersonalDetail;
use App\Models\Task;
use App\Models\TimeEntry;
use App\Models\TimeOffRequest;
use App\Modules\AddonRegistry;
use App\Support\AgreementMerge;
use App\Support\Auth\Totp;
use App\Support\Ledger\AccountTypes;
use App\Support\Ledger\LedgerPosting;
use App\Support\Ledger\LedgerSettings;
use App\Support\Permissions;
use App\Support\Phone\PhoneNumber;
use App\Support\Phone\PhoneSettings;
use App\Support\Phone\Twilio;
use App\Support\PortalPermissions;
use App\Support\ProjectScope;
use App\Support\SafeHtml;
use App\Support\SignatureImage;
use App\Support\Solar\SolarCalculator;
use App\Support\Solar\SolarSettings;
use App\Support\Telegram\TelegramAlerts;
use Carbon\CarbonImmutable;
use Illuminate\Database\ConnectionInterface;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Copies the legacy (Perfex-based) CRM into this schema from a restored copy of its database.
 *
 * Read-only on the legacy side: it only runs SELECT queries there and reads upload files. Every
 * imported row is recorded in legacy_records, so running it again updates the same records
 * instead of creating duplicates. Staff and contacts keep their legacy password hash and switch
 * to a Laravel hash at their first sign-in (see LegacyPassword).
 */
class LegacyImporter
{
    /** @var array<string, array{read: int, created: int, updated: int, skipped: int}> */
    public array $report = [];

    /** @var list<string> */
    public array $warnings = [];

    /** @var list<string> legacy data with no place in the new CRM yet */
    public array $notImported = [];

    /** @var array<string, array<int, int>> legacy table => legacy id => new id */
    private array $map = [];

    /** @var array<int, string> */
    private array $statusKeys = [];

    /** @var array<int, string> */
    private array $sourceKeys = [];

    private ?int $fallbackStaff = null;

    private ?string $systemLanguage = null;

    /** @var array<int, string>|null */
    private ?array $clientLanguages = null;

    private CarbonImmutable $now;

    /** The legacy CRM's default_timezone; its date columns hold this local time. */
    public const TIMEZONE = 'America/New_York';

    /** Legacy staff permission features that map onto a grant in the new CRM. */
    private const STAFF_GRANTS = [
        'leads' => Permissions::LEADS_VIEW_ALL,
        'customers' => Permissions::CUSTOMERS_MANAGE,
        'projects' => Permissions::PROJECTS_MANAGE,
        'tasks' => Permissions::PROJECTS_MANAGE,
        'invoices' => Permissions::SALES_MANAGE,
        'estimates' => Permissions::SALES_MANAGE,
        'payments' => Permissions::SALES_MANAGE,
        'expenses' => Permissions::SALES_MANAGE,
        'credit_notes' => Permissions::SALES_MANAGE,
        'support' => Permissions::SUPPORT_MANAGE,
        'tickets' => Permissions::SUPPORT_MANAGE,
        'file_sharing' => Permissions::FILES_MANAGE,
        'appointly' => Permissions::APPOINTMENTS_MANAGE,
        'knowledge_base' => Permissions::KNOWLEDGE_BASE_MANAGE,
        'training_manual_books' => Permissions::TRAINING_MANAGE,
        'training_manual_articles' => Permissions::TRAINING_MANAGE,
    ];

    /** contact_permissions.permission_id in the legacy CRM. */
    private const CONTACT_RIGHTS = [
        1 => PortalPermissions::INVOICES, 2 => PortalPermissions::ESTIMATES, 3 => PortalPermissions::CONTRACTS,
        4 => PortalPermissions::PROPOSALS, 5 => PortalPermissions::SUPPORT, 6 => PortalPermissions::PROJECTS,
    ];

    /** Project custom fields that fill a field of their own on the project. */
    private const SCOPE_FIELD = '/^\s*scope\s+of\s+work\s*:?\s*$/i';

    private const PERMIT_FIELD = '/^permit\s+(needed|required)[:?]?$/i';

    /** Legacy customfields.fieldto => record type here, and the source its records were imported from. */
    private const FIELD_RECORDS = [
        'customers' => ['customer', 'clients'], 'contacts' => ['contact', 'contacts'], 'projects' => ['project', 'projects'],
        'tasks' => ['task', 'tasks'], 'estimate' => ['estimate', 'estimates'], 'invoice' => ['invoice', 'invoices'],
        'credit_note' => ['credit_note', 'creditnotes'], 'contracts' => ['contract', 'contracts'],
        'proposal' => ['proposal', 'proposals'], 'staff' => ['staff', 'staff'],
    ];

    /** Legacy taggables.rel_type => record type here, and the source its records were imported from. Lead tags stay on the lead. */
    private const TAG_RECORDS = [
        'customer' => ['customer', 'clients'], 'project' => ['project', 'projects'], 'task' => ['task', 'tasks'],
        'estimate' => ['estimate', 'estimates'], 'invoice' => ['invoice', 'invoices'], 'credit_note' => ['credit_note', 'creditnotes'],
        'contract' => ['contract', 'contracts'], 'proposal' => ['proposal', 'proposals'], 'ticket' => ['ticket', 'tickets'],
    ];

    /**
     * The legacy CRM stored history as language keys plus serialized arguments. These are its English
     * sentences, reworded. {1}, {2}… are the arguments; a leading actor name in the legacy wording is
     * dropped because the History panel shows who did it.
     */
    private const HISTORY_WORDING = [
        'not_lead_activity_created' => 'Created the lead',
        'not_lead_activity_converted' => 'Converted the lead to a customer',
        'not_lead_activity_created_proposal' => 'Created proposal {1}',
        'not_lead_activity_added_attachment' => 'Added an attachment',
        'not_lead_activity_contacted' => 'Contacted the lead on {2}',
        'not_lead_activity_assigned_to' => 'Assigned the lead to {2}',
        'not_lead_activity_assigned_from_form' => 'Lead assigned to {1}',
        'not_activity_new_reminder_created' => 'Set a reminder for {1} on {2}',
        'not_activity_new_task_created' => 'Created task {1}',
        'not_lead_activity_converted_email' => 'Lead email {1} changed; the customer was added with {2}',
        'not_lead_activity_status_updated' => 'Changed the status from {2} to {3}',
        'not_lead_imported_from_form' => 'Lead came in from {1}',
        'not_received_lead_imported_email_integration' => 'Lead came in from the email integration',
        'estimate_activity_created' => 'Created the estimate',
        'invoice_activity_created' => 'Created the invoice',
        'estimate_activity_added_attachment' => 'Added an attachment',
        'invoice_activity_added_attachment' => 'Added an attachment',
        'invoice_activity_status_updated' => 'Status changed from {1} to {2}',
        'not_estimate_status_updated' => 'Status changed from {1} to {2}',
        'not_estimate_invoice_deleted' => 'Deleted the invoice made from this estimate',
        'invoice_activity_payment_made_by_staff' => 'Recorded a payment of {1} (payment {2})',
        'invoice_activity_payment_made_by_client' => 'Customer paid {1} (payment {2})',
        'invoice_activity_record_payment_email_to_customer' => 'Payment recorded; receipt emailed to {1}',
        'user_sent_overdue_reminder' => 'Sent an overdue reminder to {1}',
        'estimate_activity_client_declined' => 'Customer declined the estimate',
        'estimate_activity_client_accepted_and_converted' => 'Customer accepted the estimate; it became invoice {1}',
        'estimate_activity_converted' => 'Converted to invoice {1}',
        'invoice_activity_sent_to_client' => 'Emailed the invoice to {1}',
        'invoice_estimate_activity_sent_to_client' => 'Emailed the estimate to {1}',
        'invoice_activity_auto_converted_from_estimate' => 'Created from estimate {1}',
        'invoice_activity_auto_converted_from_proposal' => 'Created from proposal {1}',
        'invoice_activity_number_changed' => 'Number changed from {1} to {2}',
        'not_expiry_reminder_sent' => 'Expiry reminder sent to {1}',
        'sms_reminder_sent_to' => 'SMS reminder sent to {1}',
    ];

    /** Legacy status numbers in history entries. */
    private const HISTORY_STATUSES = [
        'invoice' => [1 => 'Unpaid', 2 => 'Paid', 3 => 'Partially paid', 4 => 'Overdue', 5 => 'Cancelled', 6 => 'Draft'],
        'estimate' => [1 => 'Draft', 2 => 'Sent', 3 => 'Declined', 4 => 'Accepted', 5 => 'Expired'],
    ];

    private const FIELD_TYPES = [
        'textarea' => 'textarea', 'number' => 'number', 'date_picker' => 'date', 'select' => 'select',
        'multiselect' => 'multiselect', 'checkbox' => 'multiselect', 'link' => 'link',
    ];

    /** Legacy accounting key_name => built-in account here. */
    private const ACCOUNT_KEYS = [
        'acc_accounts_receivable' => 'receivable',
        'acc_sales' => 'sales',
        'acc_discounts_given_cos' => 'discounts',
        'acc_income_tax_payable' => 'sales_tax',
        'acc_cash_and_cash_equivalents' => 'cash',
        'acc_uncategorised_expense' => 'uncategorised_expense',
    ];

    /** English names of legacy accounting accounts that were stored as language keys (filled from the module's language file). */
    private const ACCOUNT_LABELS = [
        'acc_accounts_receivable' => 'Accounts Receivable (A/R)',
        'acc_accrued_holiday_payable' => 'Accrued holiday payable',
        'acc_accrued_liabilities' => 'Accrued liabilities',
        'acc_accrued_non_current_liabilities' => 'Accrued non-current liabilities',
        'acc_accumulated_depreciation_on_property_plant_and_equipment' => 'Accumulated depreciation on property, plant and equipment',
        'acc_allowance_for_bad_debts' => 'Allowance for bad debts',
        'acc_amortisation_expense' => 'Amortisation expense',
        'acc_assets_held_for_sale' => 'Assets held for sale',
        'acc_available_for_sale_assets_short_term' => 'Available for sale assets (short-term)',
        'acc_bad_debts' => 'Bad debts',
        'acc_bank_charges' => 'Bank charges',
        'acc_billable_expense_income' => 'Billable Expense Income',
        'acc_cash_and_cash_equivalents' => 'Cash and cash equivalents',
        'acc_change_in_inventory_cos' => 'Change in inventory - COS',
        'acc_commissions_and_fees' => 'Commissions and fees',
        'acc_cost_of_sales' => 'Cost of sales',
        'acc_deferred_tax_assets' => 'Deferred tax assets',
        'acc_direct_labour_cos' => 'Direct labour - COS',
        'acc_discounts_given_cos' => 'Discounts given - COS',
        'acc_dividend_disbursed' => 'Dividend disbursed',
        'acc_dividend_income' => 'Dividend income',
        'acc_dividends_payable' => 'Dividends payable',
        'acc_dues_and_subscriptions' => 'Dues and Subscriptions',
        'acc_equipment_rental' => 'Equipment rental',
        'acc_equity_in_earnings_of_subsidiaries' => 'Equity in earnings of subsidiaries',
        'acc_freight_and_delivery_cos' => 'Freight and delivery - COS',
        'acc_goodwill' => 'Goodwill',
        'acc_income_tax_expense' => 'Income tax expense',
        'acc_income_tax_payable' => 'Income tax payable',
        'acc_insurance_disability' => 'Insurance - Disability',
        'acc_insurance_general' => 'Insurance - General',
        'acc_insurance_liability' => 'Insurance - Liability',
        'acc_intangibles' => 'Intangibles',
        'acc_interest_expense' => 'Interest expense',
        'acc_interest_income' => 'Interest income',
        'acc_inventory' => 'Inventory',
        'acc_inventory_asset' => 'Inventory Asset',
        'acc_legal_and_professional_fees' => 'Legal and professional fees',
        'acc_liabilities_related_to_assets_held_for_sale' => 'Liabilities related to assets held for sale',
        'acc_long_term_debt' => 'Long-term debt',
        'acc_long_term_investments' => 'Long-term investments',
        'acc_loss_on_discontinued_operations_net_of_tax' => 'Loss on discontinued operations, net of tax',
        'acc_loss_on_disposal_of_assets' => 'Loss on disposal of assets',
        'acc_management_compensation' => 'Management compensation',
        'acc_materials_cos' => 'Materials - COS',
        'acc_meals_and_entertainment' => 'Meals and entertainment',
        'acc_office_expenses' => 'Office expenses',
        'acc_other_cos' => 'Other - COS',
        'acc_other_comprehensive_income' => 'Other comprehensive income',
        'acc_other_general_and_administrative_expenses' => 'Other general and administrative expenses',
        'acc_other_operating_income_expenses' => 'Other operating income (expenses)',
        'acc_other_selling_expenses' => 'Other selling expenses',
        'acc_other_type_of_expenses_advertising_expenses' => 'Other Types of Expenses-Advertising Expenses',
        'acc_overhead_cos' => 'Overhead - COS',
        'acc_payroll_clearing' => 'Payroll Clearing',
        'acc_payroll_expenses' => 'Payroll Expenses',
        'acc_payroll_liabilities' => 'Payroll liabilities',
        'acc_prepaid_expenses' => 'Prepaid Expenses',
        'acc_property_plant_and_equipment' => 'Property, plant and equipment',
        'acc_purchases' => 'Purchases',
        'acc_reconciliation_discrepancies' => 'Reconciliation Discrepancies',
        'acc_rent_or_lease_payments' => 'Rent or lease payments',
        'acc_repair_and_maintenance' => 'Repair and maintenance',
        'acc_retained_earnings' => 'Retained Earnings',
        'acc_revenue_general' => 'Revenue - General',
        'acc_sales' => 'Sales',
        'acc_sales_retail' => 'Sales - retail',
        'acc_sales_wholesale' => 'Sales - wholesale',
        'acc_sales_of_product_income' => 'Sales of Product Income',
        'acc_share_capital' => 'Share capital',
        'acc_shipping_and_delivery_expense' => 'Shipping and delivery expense',
        'acc_short_term_debit' => 'Short-term debit',
        'acc_stationery_and_printing' => 'Stationery and printing',
        'acc_subcontractors_cos' => 'Subcontractors - COS',
        'acc_supplies' => 'Supplies',
        'acc_travel_expenses_general_and_admin_expenses' => 'Travel expenses - general and admin expenses',
        'acc_travel_expenses_selling_expense' => 'Travel expenses - selling expense',
        'acc_unapplied_cash_payment_income' => 'Unapplied Cash Payment Income',
        'acc_uncategorised_asset' => 'Uncategorised Asset',
        'acc_uncategorised_expense' => 'Uncategorised Expense',
        'acc_uncategorised_income' => 'Uncategorised Income',
        'acc_undeposited_funds' => 'Undeposited Funds',
        'acc_unrealised_loss_on_securities_net_of_tax' => 'Unrealised loss on securities, net of tax',
        'acc_utilities' => 'Utilities',
        'acc_wage_expenses' => 'Wage expenses',
        'acc_credit_card' => 'Credit Card',
        'acc_accounts_payable' => 'Accounts Payable (A/P)',
        'acc_opening_balance_equity' => 'Opening Balance Equity',
    ];

    /** Legacy account_detail_type_id => [type here, detail type name] (from Accounting_model::get_account_type_details). */
    private const ACCOUNT_DETAILS = [
        1 => ['accounts_receivable', 'Accounts Receivable (A/R)'],
        2 => ['current_assets', 'Allowance for bad debts'],
        3 => ['current_assets', 'Assets available for sale'],
        4 => ['current_assets', 'Development Costs'],
        5 => ['current_assets', 'Inventory'],
        6 => ['current_assets', 'Investments - Other'],
        7 => ['current_assets', 'Loans To Officers'],
        8 => ['current_assets', 'Loans To Others'],
        9 => ['current_assets', 'Loans To Shareholders'],
        10 => ['current_assets', 'Other current assets'],
        11 => ['current_assets', 'Prepaid Expenses'],
        12 => ['current_assets', 'Retainage'],
        13 => ['current_assets', 'Undeposited Funds'],
        14 => ['bank', 'Bank'],
        15 => ['cash', 'Cash and cash equivalents'],
        16 => ['cash', 'Cash on hand'],
        17 => ['cash', 'Client trust account'],
        18 => ['cash', 'Money Market'],
        19 => ['cash', 'Rents Held in Trust'],
        20 => ['cash', 'Savings'],
        21 => ['fixed_assets', 'Accumulated depletion'],
        22 => ['fixed_assets', 'Accumulated depreciation on property, plant and equipment'],
        23 => ['fixed_assets', 'Buildings'],
        24 => ['fixed_assets', 'Depletable Assets'],
        25 => ['fixed_assets', 'Furniture and Fixtures'],
        26 => ['fixed_assets', 'Land'],
        27 => ['fixed_assets', 'Leasehold Improvements'],
        28 => ['fixed_assets', 'Machinery and equipment'],
        29 => ['fixed_assets', 'Other fixed assets'],
        30 => ['fixed_assets', 'Vehicles'],
        31 => ['non_current_assets', 'Accumulated amortisation of non-current assets'],
        32 => ['non_current_assets', 'Assets held for sale'],
        33 => ['non_current_assets', 'Deferred tax'],
        34 => ['non_current_assets', 'Goodwill'],
        35 => ['non_current_assets', 'Intangible Assets'],
        36 => ['non_current_assets', 'Lease Buyout'],
        37 => ['non_current_assets', 'Licences'],
        38 => ['non_current_assets', 'Long-term investments'],
        39 => ['non_current_assets', 'Organisational Costs'],
        40 => ['non_current_assets', 'Other non-current assets'],
        41 => ['non_current_assets', 'Security Deposits'],
        42 => ['accounts_payable', 'Accounts Payable (A/P)'],
        43 => ['credit_card', 'Credit Card'],
        44 => ['current_liabilities', 'Accrued liabilities'],
        45 => ['current_liabilities', 'Client Trust Accounts - Liabilities'],
        46 => ['current_liabilities', 'Current Tax Liability'],
        47 => ['current_liabilities', 'Current portion of obligations under finance leases'],
        48 => ['current_liabilities', 'Dividends payable'],
        50 => ['current_liabilities', 'Income tax payable'],
        51 => ['current_liabilities', 'Insurance payable'],
        52 => ['current_liabilities', 'Line of Credit'],
        53 => ['current_liabilities', 'Loan Payable'],
        54 => ['current_liabilities', 'Other current liabilities'],
        55 => ['current_liabilities', 'Payroll Clearing'],
        56 => ['current_liabilities', 'Payroll liabilities'],
        58 => ['current_liabilities', 'Prepaid Expenses Payable'],
        59 => ['current_liabilities', 'Rents in trust - Liability'],
        60 => ['current_liabilities', 'Sales and service tax payable'],
        61 => ['non_current_liabilities', 'Accrued holiday payable'],
        62 => ['non_current_liabilities', 'Accrued non-current liabilities'],
        63 => ['non_current_liabilities', 'Liabilities related to assets held for sale'],
        64 => ['non_current_liabilities', 'Long-term debt'],
        65 => ['non_current_liabilities', 'Notes Payable'],
        66 => ['non_current_liabilities', 'Other non-current liabilities'],
        67 => ['non_current_liabilities', 'Shareholder Notes Payable'],
        68 => ['equity', 'Accumulated adjustment'],
        69 => ['equity', 'Dividend disbursed'],
        70 => ['equity', 'Equity in earnings of subsidiaries'],
        71 => ['equity', 'Opening Balance Equity'],
        72 => ['equity', 'Ordinary shares'],
        73 => ['equity', 'Other comprehensive income'],
        74 => ['equity', 'Owner\'s Equity'],
        75 => ['equity', 'Paid-in capital or surplus'],
        76 => ['equity', 'Partner Contributions'],
        77 => ['equity', 'Partner Distributions'],
        78 => ['equity', 'Partner\'s Equity'],
        79 => ['equity', 'Preferred shares'],
        80 => ['equity', 'Retained Earnings'],
        81 => ['equity', 'Share capital'],
        82 => ['equity', 'Treasury Shares'],
        83 => ['income', 'Discounts/Refunds Given'],
        84 => ['income', 'Non-Profit Income'],
        85 => ['income', 'Other Primary Income'],
        86 => ['income', 'Revenue - General'],
        87 => ['income', 'Sales - retail'],
        88 => ['income', 'Sales - wholesale'],
        89 => ['income', 'Sales of Product Income'],
        90 => ['income', 'Service/Fee Income'],
        91 => ['income', 'Unapplied Cash Payment Income'],
        92 => ['other_income', 'Dividend income'],
        93 => ['other_income', 'Interest earned'],
        94 => ['other_income', 'Loss on disposal of assets'],
        95 => ['other_income', 'Other Investment Income'],
        96 => ['other_income', 'Other Miscellaneous Income'],
        97 => ['other_income', 'Other operating income'],
        98 => ['other_income', 'Tax-Exempt Interest'],
        99 => ['other_income', 'Unrealised loss on securities, net of tax'],
        100 => ['cost_of_sales', 'Cost of labour - COS'],
        101 => ['cost_of_sales', 'Equipment rental - COS'],
        102 => ['cost_of_sales', 'Freight and delivery - COS'],
        103 => ['cost_of_sales', 'Other costs of sales - COS'],
        104 => ['cost_of_sales', 'Supplies and materials - COS'],
        105 => ['expenses', 'Advertising/Promotional'],
        106 => ['expenses', 'Amortisation expense'],
        107 => ['expenses', 'Auto'],
        108 => ['expenses', 'Bad debts'],
        109 => ['expenses', 'Bank charges'],
        110 => ['expenses', 'Charitable Contributions'],
        111 => ['expenses', 'Commissions and fees'],
        112 => ['expenses', 'Cost of Labour'],
        113 => ['expenses', 'Dues and Subscriptions'],
        114 => ['expenses', 'Equipment rental'],
        115 => ['expenses', 'Finance costs'],
        116 => ['expenses', 'Income tax expense'],
        117 => ['expenses', 'Insurance'],
        118 => ['expenses', 'Interest paid'],
        119 => ['expenses', 'Legal and professional fees'],
        120 => ['expenses', 'Loss on discontinued operations, net of tax'],
        121 => ['expenses', 'Management compensation'],
        122 => ['expenses', 'Meals and entertainment'],
        123 => ['expenses', 'Office/General Administrative Expenses'],
        124 => ['expenses', 'Other Miscellaneous Service Cost'],
        125 => ['expenses', 'Other selling expenses'],
        126 => ['expenses', 'Payroll Expenses'],
        127 => ['expenses', 'Rent or Lease of Buildings'],
        128 => ['expenses', 'Repair and maintenance'],
        129 => ['expenses', 'Shipping and delivery expense'],
        130 => ['expenses', 'Supplies and materials'],
        131 => ['expenses', 'Taxes Paid'],
        132 => ['expenses', 'Travel expenses - general and admin expenses'],
        133 => ['expenses', 'Travel expenses - selling expense'],
        134 => ['expenses', 'Unapplied Cash Bill Payment Expense'],
        135 => ['expenses', 'Utilities'],
        136 => ['other_expense', 'Amortisation'],
        137 => ['other_expense', 'Depreciation'],
        138 => ['other_expense', 'Exchange Gain or Loss'],
        139 => ['other_expense', 'Other Expense'],
        140 => ['other_expense', 'Penalties and settlements'],
        141 => ['current_assets', 'Employee Cash Advances'],
    ];

    /** Posting role here => legacy tbloptions name holding the account id. payment_account is credited, deposit_to debited. */
    private const ACCOUNT_OPTIONS = [
        'receivable' => 'acc_invoice_deposit_to',
        'sales' => 'acc_invoice_payment_account',
        'discounts' => 'acc_invoice_discount_deposit_to',
        'sales_tax' => 'acc_tax_payment_account',
        'deposit' => 'acc_payment_deposit_to',
        'expense' => 'acc_expense_deposit_to',
        'paid_from' => 'acc_expense_payment_account',
    ];

    private const AUTO_OPTIONS = [
        'invoice' => 'acc_invoice_automatic_conversion',
        'credit_note' => 'acc_credit_note_automatic_conversion',
        'payment' => 'acc_payment_automatic_conversion',
        'expense' => 'acc_expense_automatic_conversion',
    ];

    /**
     * Expense category here => patterns for the name of the legacy expense account it should post
     * to, best first. Accounts Smart Choice named itself are tried before the module's stock ones.
     */
    private const CATEGORY_WORDS = [
        'materials' => ['/^materials/i', '/material|supplies/i'],
        'labor' => ['/^labou?r/i', '/labou?r|wage/i'],
        'subcontractor' => ['/subcontract/i'],
        'equipment' => ['/^equipment/i', '/tools?\b.*equipment|equipment/i'],
        'permits' => ['/^permit/i', '/permit|inspection/i'],
        'vehicle' => ['/^vehicle/i', '/vehicle|fuel|mileage/i'],
        'travel' => ['/^travel/i', '/travel|lodging|parking/i'],
        'office' => ['/^general office/i', '/office/i'],
        'marketing' => ['/marketing|advertis/i', '/lead generation/i'],
        'software' => ['/^software/i', '/software|subscription|cloud/i'],
    ];

    public function __construct(
        private ConnectionInterface $legacy,
        private string $prefix = 'tbl',
        private ?string $uploads = null,
        private bool $dryRun = false,
        private ?string $media = null,
        private ?string $oldHost = null,
    ) {
        $this->now = CarbonImmutable::now();
    }

    /** @param list<string>|null $only */
    public function run(?array $only = null): void
    {
        $steps = [
            'staff' => fn () => $this->staff(),
            'catalogs' => fn () => $this->catalogs(),
            'forms' => fn () => $this->leadForms(),
            'leads' => fn () => $this->leads(),
            'customers' => fn () => $this->customers(),
            'contacts' => fn () => $this->contacts(),
            'projects' => fn () => $this->projects(),
            'tickets' => fn () => $this->tickets(),
            'sales' => fn () => $this->sales(),
            'agreements' => fn () => $this->agreements(),
            'templates' => fn () => $this->agreementTemplates(),
            'expenses' => fn () => $this->expenses(),
            'tasks' => fn () => $this->tasks(),
            'purchasing' => fn () => $this->purchasing(),
            'signoffs' => fn () => $this->signoffs(),
            'team' => fn () => $this->team(),
            'files' => fn () => $this->files(),
            'work' => fn () => $this->work(),
            'booking' => fn () => $this->bookingPage(),
            'visits' => fn () => $this->visits(),
            'meetings' => fn () => $this->videoMeetings(),
            'applicants' => fn () => $this->jobApplications(),
            'store' => fn () => $this->onlineStore(),
            'reminders' => fn () => $this->reminders(),
            'events' => fn () => $this->calendarEvents(),
            'todos' => fn () => $this->todos(),
            'bookmarks' => fn () => $this->staffLinks(),
            'timeline' => fn () => $this->timeline(),
            'notes' => fn () => $this->recordNotes(),
            'knowledge' => fn () => $this->knowledgeBase(),
            'announcements' => fn () => $this->announcements(),
            'replies' => fn () => $this->predefinedReplies(),
            'items' => fn () => $this->priceList(),
            'training' => fn () => $this->training(),
            'chat' => fn () => $this->chat(),
            'timeoff' => fn () => $this->timeOff(),
            'worklog' => fn () => $this->workLog(),
            'customfields' => fn () => $this->customFieldValues(),
            'tags' => fn () => $this->recordTags(),
            'history' => fn () => $this->history(),
            'views' => fn () => $this->customerViews(),
            'activity' => fn () => $this->staffActivity(),
            'accounting' => fn () => $this->accountingChart(),
            'phone' => fn () => $this->phone(),
            'alarms' => fn () => $this->alarms(),
            'telegram' => fn () => $this->telegramSettings(),
            'solar' => fn () => $this->solar(),
        ];

        foreach ($steps as $name => $step) {
            $this->loadMap();
            if ($only === null || in_array($name, $only, true)) {
                $step();
            }
        }

        // Invoices, payments and expenses arrive without model events, so their ledger entries are posted here.
        if ($only === null || array_intersect($only, ['sales', 'expenses', 'accounting']) !== []) {
            foreach (LedgerPosting::rebuild() as $kind => $entries) {
                $this->report['ledger entries: '.$kind] = ['read' => 0, 'created' => $entries, 'updated' => 0, 'skipped' => 0];
            }
        }

        // Last, so it also covers text the steps above just wrote.
        if ($this->oldHost !== null && trim($this->oldHost) !== '' && ($only === null || in_array('links', $only, true))) {
            $this->oldLinks();
        }

        $this->notImported();
    }

    /** Moves imported text off the old CRM's address (see OldLinks). */
    private function oldLinks(): void
    {
        $this->loadMap();
        $links = new OldLinks((string) $this->oldHost, $this->uploads, $this->media, $this->dryRun,
            fn (string $source, int $id): ?int => $this->target($source, $id), fn (): int => $this->fallbackStaff());
        $links->run();
        $this->report['old CRM links'] = ['read' => $links->counts['rows checked'], 'created' => $links->counts['images copied'] + $links->counts['files copied'],
            'updated' => $links->counts['rows changed'], 'skipped' => $links->counts['dropped']];
        array_push($this->warnings, ...$links->warnings);
    }

    // ----- Staff and identity -------------------------------------------------------------

    private function staff(): void
    {
        foreach ($this->rows('staff', 'staffid') as $row) {
            $email = $this->email($row->email ?? null);
            $grants = [];
            foreach ($this->rowsWhere('staff_permissions', 'staff_id', $row->staffid) as $permission) {
                $feature = (string) ($permission->feature ?? '');
                $capability = (string) ($permission->capability ?? '');
                if (str_starts_with($feature, 'accounting')) {
                    $grants[] = $capability === 'view' ? Permissions::ACCOUNTING_VIEW : Permissions::ACCOUNTING_MANAGE;
                } elseif ($feature === 'leads' && $capability === 'delete') {
                    $grants[] = Permissions::LEADS_DELETE;
                } elseif ($feature === 'leads' ? $capability === 'view' : (isset(self::STAFF_GRANTS[$feature]) && in_array($capability, ['create', 'edit', 'delete'], true))) {
                    // Legacy "view own" rights need no grant here: staff already see their own records.
                    $grants[] = self::STAFF_GRANTS[$feature];
                } elseif ($capability === 'view' && isset(self::STAFF_GRANTS[$feature]) && ($view = array_search(self::STAFF_GRANTS[$feature], Permissions::IMPLIED_BY, true)) !== false) {
                    // Global "view" on invoices, estimates, payments, expenses or credit notes: read-only sales access.
                    $grants[] = $view;
                }
            }
            // A manage grant already includes seeing.
            $grants = array_filter($grants, fn (string $grant): bool => ! isset(Permissions::IMPLIED_BY[$grant]) || ! in_array(Permissions::IMPLIED_BY[$grant], $grants, true));
            $values = [
                'name' => $this->name($row->firstname ?? '', $row->lastname ?? '', $email ?? 'Staff '.$row->staffid),
                'role' => (int) ($row->admin ?? 0) === 1 ? 'admin' : 'staff',
                'permissions' => json_encode(array_values(array_unique($grants))),
                'contact_phone' => $this->clip($row->phonenumber ?? null, 50),
                'disabled_at' => (int) ($row->active ?? 1) === 1 ? null : $this->now,
                'locale' => $this->legacyLocale($row->default_language ?? null),
            ];
            $this->upsertUser('staff', (int) $row->staffid, $email, $values, $row->password ?? null, $row->datecreated ?? null);
            $this->keepAuthenticator((int) $row->staffid, $row);
        }

        $this->fallbackStaff = DB::table('users')->where('role', 'admin')->whereNull('disabled_at')->orderBy('id')->value('id');
    }

    /**
     * Legacy staff who used Google Authenticator (two_factor_auth_enabled = 2) keep the same app
     * entry: the secret is standard TOTP. Email codes (= 1) have no equivalent and are reported.
     */
    private function keepAuthenticator(int $staffId, object $row): void
    {
        $userId = $this->target('staff', $staffId);
        $mode = (int) ($row->two_factor_auth_enabled ?? 0);
        if ($userId === null || $mode === 0) {
            return;
        }
        $secret = strtoupper(trim((string) ($row->google_auth_secret ?? '')));
        if ($mode !== 2 || ! Totp::isValidSecret($secret)) {
            $this->warnings[] = "staff #{$staffId} used email sign-in codes; ask them to turn on two-step sign-in from their profile.";

            return;
        }
        if (! $this->dryRun && DB::table('users')->where('id', $userId)->whereNull('two_factor_secret')->exists()) {
            DB::table('users')->where('id', $userId)->update([
                'two_factor_secret' => Crypt::encryptString($secret),
                'two_factor_confirmed_at' => $this->now,
            ]);
        }
    }

    private function contacts(): void
    {
        foreach ($this->rows('contacts', 'id') as $row) {
            $account = $this->target('clients', $row->userid ?? null);
            $email = $this->email($row->email ?? null);
            if ($account === null) {
                $this->skip('contacts', "contact #{$row->id} has no imported customer");

                continue;
            }
            $rights = [];
            foreach ($this->rowsWhere('contact_permissions', 'userid', $row->id) as $permission) {
                if (isset(self::CONTACT_RIGHTS[(int) $permission->permission_id])) {
                    $rights[] = self::CONTACT_RIGHTS[(int) $permission->permission_id];
                }
            }
            $values = [
                'name' => $this->name($row->firstname ?? '', $row->lastname ?? '', $email ?? 'Contact '.$row->id),
                'role' => 'customer',
                'customer_account_id' => $account,
                'contact_phone' => $this->clip($row->phonenumber ?? null, 50),
                'contact_title' => $this->clip($row->title ?? null, 100),
                'portal_permissions' => json_encode(PortalPermissions::normalize($rights)),
                'portal_access_disabled_at' => (int) ($row->active ?? 1) === 1 ? null : $this->now,
                // Perfex keeps the language on the customer; every contact of it reads in that language.
                'locale' => $this->legacyLocale($this->clientLanguage($row->userid ?? null)),
            ];
            $this->upsertUser('contacts', (int) $row->id, $email, $values, $row->password ?? null, $row->datecreated ?? null);
        }
    }

    /**
     * Staff and contacts. Someone with no valid email, or whose email already belongs to another
     * person here (for example a contact who is also staff), is imported without sign-in so their
     * name, history and links survive. The report lists them.
     */
    private function upsertUser(string $source, int $id, ?string $email, array $values, ?string $legacyHash, mixed $created): void
    {
        $existing = $this->target($source, $id);
        $current = $existing === null ? null : DB::table('users')->where('id', $existing)->first(['legacy_password_hash', 'email']);
        // The language comes across until the person signs in here, after which it is theirs to choose.
        if ($existing !== null && $current?->legacy_password_hash === null) {
            unset($values['locale']);
        }
        $legacyHash = LegacyPassword::supported($legacyHash) ? $legacyHash : null;
        $owner = $email === null ? null : DB::table('users')->where('email', $email)->value('id');
        $usable = $email !== null && ($owner === null || $owner === $existing);
        if (! $usable && $current?->email !== null) {
            // An administrator already gave this person an email here: leave their account as it is.
            unset($values['disabled_at'], $values['portal_access_disabled_at']);
            $email = null;
            $legacyHash = null;
        } elseif (! $usable) {
            $why = $email === null ? 'has no valid email' : "shares {$email} with another user here";
            $this->warnings[] = "{$source} #{$id} {$why}; imported without sign-in. Add an email to let them sign in.";
            $email = null;
            $legacyHash = null;
            $values[$source === 'staff' ? 'disabled_at' : 'portal_access_disabled_at'] = $this->now;
        }
        if ($existing !== null) {
            // Keep the legacy hash only until the person has signed in here (then it is null).
            if ($current?->legacy_password_hash !== null && $legacyHash !== null) {
                $values['legacy_password_hash'] = $legacyHash;
            }
            // Never take away an email someone added here after an earlier import.
            $values['email'] = $email ?? $current?->email;
            DB::table('users')->where('id', $existing)->update($values + ['updated_at' => $this->now]);
            $this->count($source, 'updated');

            return;
        }
        if ($usable && $legacyHash === null) {
            $this->warnings[] = "{$source} #{$id} ({$email}) has no usable legacy password and must use \"Forgot password\".";
        }

        $newId = DB::table('users')->insertGetId($values + [
            'email' => $email,
            'email_verified_at' => null,
            // Unusable random password: sign-in goes through the legacy hash until it is replaced.
            'password' => Hash::make(Str::random(64)),
            'legacy_password_hash' => $legacyHash,
            'created_at' => $this->date($created) ?? $this->now,
            'updated_at' => $this->now,
        ]);
        $this->remember($source, $id, 'users', $newId);
        $this->count($source, 'created');
    }

    // ----- Leads --------------------------------------------------------------------------

    private function catalogs(): void
    {
        foreach ($this->rows('leads_status', 'id') as $row) {
            $name = $this->clip($row->name ?? '', 80) ?: 'Status '.$row->id;
            $key = LeadStatus::query()->whereRaw('lower(name) = ?', [Str::lower($name)])->value('key');
            if ($key === null) {
                $key = LeadCatalogController::uniqueKey(LeadStatus::class, $name);
                $color = preg_match('/^#[0-9a-fA-F]{6}$/', (string) ($row->color ?? '')) ? $row->color : '#64748b';
                $outcome = Str::contains(Str::lower($name), ['won', 'customer', 'converted']) ? 'won' : (Str::contains(Str::lower($name), ['lost', 'junk']) ? 'lost' : 'open');
                LeadStatus::create(['key' => $key, 'name' => $name, 'color' => $color, 'outcome' => $outcome, 'position' => (int) ($row->statusorder ?? 0)]);
                $this->count('leads_status', 'created');
            } else {
                $this->count('leads_status', 'updated');
            }
            $this->statusKeys[(int) $row->id] = $key;
        }
        foreach ($this->rows('leads_sources', 'id') as $row) {
            $name = $this->clip($row->name ?? '', 80) ?: 'Source '.$row->id;
            $key = LeadSource::query()->whereRaw('lower(name) = ?', [Str::lower($name)])->value('key');
            if ($key === null) {
                $key = LeadCatalogController::uniqueKey(LeadSource::class, $name);
                LeadSource::create(['key' => $key, 'name' => $name, 'position' => (int) LeadSource::max('position') + 1]);
                $this->count('leads_sources', 'created');
            } else {
                $this->count('leads_sources', 'updated');
            }
            $this->sourceKeys[(int) $row->id] = $key;
        }
    }

    /** Web-to-lead forms keep their legacy key, so /forms/wtl/{key} links can point at the new form page. */
    private function leadForms(): void
    {
        if (! $this->hasTable('web_to_lead')) {
            return;
        }
        if ($this->statusKeys === [] && $this->sourceKeys === []) {
            $this->catalogs();
        }
        $aliases = ['phonenumber' => 'phone'];
        foreach ($this->rows('web_to_lead', 'id') as $row) {
            $fields = [];
            foreach (json_decode((string) ($row->form_data ?? ''), true) ?: [] as $field) {
                $name = $aliases[$field['name'] ?? ''] ?? ($field['name'] ?? '');
                if (isset(LeadForm::FIELDS[$name]) && ! in_array($name, array_column($fields, 'name'), true)) {
                    $fields[] = ['name' => $name, 'required' => filter_var($field['required'] ?? false, FILTER_VALIDATE_BOOLEAN)];
                }
            }
            $responsible = $this->target('staff', $row->responsible ?? null);
            $key = preg_match('/^[A-Za-z0-9]{8,64}$/', (string) ($row->form_key ?? '')) ? $row->form_key : Str::random(40);
            $formId = $this->upsert('web_to_lead', (int) $row->id, 'lead_forms', [
                'form_key' => $key,
                'name' => $this->clip($row->name ?? '', 120) ?: 'Web form '.$row->id,
                'source' => $this->sourceKeys[(int) ($row->lead_source ?? 0)] ?? 'website',
                'status' => $this->statusKeys[(int) ($row->lead_status ?? 0)] ?? 'new',
                'assigned_to' => $responsible,
                'fields' => json_encode($fields),
                'submit_label' => $this->clip($this->plain($row->submit_btn_name ?? null), 60) ?: 'Send',
                'success_message' => $this->clip($this->plain($row->success_submit_msg ?? null), 500) ?: 'Thank you. We will be in touch soon.',
                'notify' => (int) ($row->notify_lead_imported ?? 1) === 1,
                'allow_duplicates' => (int) ($row->allow_duplicate ?? 1) === 1,
                'is_active' => true,
                'created_by' => $this->fallbackStaff(),
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
            if ($responsible !== null) {
                DB::table('lead_form_assignees')->insertOrIgnore(['lead_form_id' => $formId, 'user_id' => $responsible]);
            }
        }
    }

    private function leads(): void
    {
        if ($this->statusKeys === [] && $this->sourceKeys === []) {
            $this->catalogs();
        }
        $custom = $this->customFields('leads');
        foreach ($this->rows('leads', 'id') as $row) {
            $status = $this->statusKeys[(int) ($row->status ?? 0)] ?? 'new';
            if ((int) ($row->lost ?? 0) === 1 || (int) ($row->junk ?? 0) === 1) {
                $status = 'lost';
            }
            $tags = $this->tags('lead', (int) $row->id);
            $values = [
                'name' => $this->clip($row->name ?? '', 255) ?: 'Lead '.$row->id,
                'email' => $this->email($row->email ?? null),
                'phone' => $this->clip($row->phonenumber ?? null, 50),
                'status' => $status,
                'source' => $this->sourceKeys[(int) ($row->source ?? 0)] ?? 'other',
                'company' => $this->clip($row->company ?? null, 200),
                'title' => $this->clip($row->title ?? null, 100),
                'website' => $this->clip($row->website ?? null, 255),
                'address' => $this->clip($row->address ?? null, 1000),
                'city' => $this->clip($row->city ?? null, 100),
                'state' => $this->clip($row->state ?? null, 100),
                'zip' => $this->clip($row->zip ?? null, 20),
                'country' => $this->country($row->country ?? null),
                'description' => $this->clip($this->plain($row->description ?? null), 10000),
                'value_cents' => $this->cents($row->lead_value ?? null),
                'tags' => $tags === [] ? null : json_encode($tags),
                'custom_fields' => ($custom[(int) $row->id] ?? []) === [] ? null : json_encode($custom[(int) $row->id]),
                'is_public' => (int) ($row->is_public ?? 0) === 1,
                'lead_form_id' => $this->target('web_to_lead', $row->from_form_id ?? null),
                'last_contacted_at' => $this->date($row->lastcontact ?? null),
                'created_by' => $this->staffId($row->addedfrom ?? null),
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ];
            $leadId = $this->upsert('leads', (int) $row->id, 'leads', $values);

            $assignees = array_filter([$this->target('staff', $row->assigned ?? null)]);
            foreach ($this->idList($row->additional_assigned_staff ?? null) as $staffId) {
                $assignees[] = $this->target('staff', $staffId);
            }
            foreach (array_unique(array_filter($assignees)) as $userId) {
                DB::table('lead_assignments')->insertOrIgnore(['lead_id' => $leadId, 'user_id' => $userId]);
            }

            foreach ($this->notes('lead', (int) $row->id) as $note) {
                $noteId = $this->target('notes', $note->id);
                $values = ['subject_type' => 'lead', 'subject_id' => $leadId, 'user_id' => $this->target('staff', $note->addedfrom ?? null),
                    'body' => $this->clip($this->plain($note->description ?? ''), 5000) ?: '(empty note)',
                    'created_at' => $this->date($note->dateadded ?? null) ?? $this->now, 'updated_at' => $this->now];
                if ($noteId === null) {
                    $this->remember('notes', (int) $note->id, 'record_notes', DB::table('record_notes')->insertGetId($values));
                } else {
                    DB::table('record_notes')->where('id', $noteId)->update($values);
                }
            }
        }
    }

    // ----- Customers ----------------------------------------------------------------------

    private function customers(): void
    {
        $this->customerSignup();
        foreach ($this->rows('clients', 'userid') as $row) {
            $name = $this->clip($row->company ?? null, 200);
            if ($name === null) {
                $contact = $this->legacy->table($this->prefix.'contacts')->where('userid', $row->userid)->orderByDesc('is_primary')->first();
                $name = $contact ? $this->name($contact->firstname ?? '', $contact->lastname ?? '', 'Customer '.$row->userid) : 'Customer '.$row->userid;
            }
            $billing = $this->address($row->billing_street ?? null, $row->billing_city ?? null, $row->billing_state ?? null, $row->billing_zip ?? null)
                ?? $this->address($row->address ?? null, $row->city ?? null, $row->state ?? null, $row->zip ?? null);
            $lead = $this->target('leads', $row->leadid ?? null);
            if ($lead !== null && DB::table('customer_accounts')->where('source_lead_id', $lead)->where('id', '!=', $this->target('clients', $row->userid) ?? 0)->exists()) {
                $lead = null;
            }
            $this->upsert('clients', (int) $row->userid, 'customer_accounts', [
                'name' => $name,
                'phone' => $this->clip($row->phonenumber ?? null, 50),
                'billing_address' => $billing,
                'service_address' => $this->address($row->shipping_street ?? null, $row->shipping_city ?? null, $row->shipping_state ?? null, $row->shipping_zip ?? null),
                'source_lead_id' => $lead,
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }

        $this->customerGroupsAndManagers();
    }

    /** Customer groups (tblcustomers_groups + tblcustomer_groups) and account managers (tblcustomer_admins). */
    private function customerGroupsAndManagers(): void
    {
        foreach ($this->hasTable('customers_groups') ? $this->rows('customers_groups', 'id') : [] as $row) {
            $name = $this->clip($this->plain($row->name ?? null), 100) ?: 'Group '.$row->id;
            $existing = $this->target('customers_groups', $row->id);
            // Two legacy groups with the same name share one group here.
            $same = DB::table('customer_groups')->where('name', $name)->when($existing, fn ($query) => $query->where('id', '!=', $existing))->value('id');
            if ($same !== null) {
                $this->remember('customers_groups', (int) $row->id, 'customer_groups', (int) $same);

                continue;
            }
            $this->upsert('customers_groups', (int) $row->id, 'customer_groups', ['name' => $name, 'created_at' => $this->now, 'updated_at' => $this->now]);
        }
        foreach ($this->hasTable('customer_groups') ? $this->rows('customer_groups', 'id') : [] as $row) {
            $group = $this->target('customers_groups', $row->groupid ?? null);
            $account = $this->target('clients', $row->customer_id ?? null);
            if ($group === null || $account === null) {
                $this->skip('customer_groups', "group membership #{$row->id} has no imported ".($group === null ? 'group' : 'customer'));

                continue;
            }
            DB::table('customer_group_members')->insertOrIgnore(['customer_group_id' => $group, 'customer_account_id' => $account]);
        }
        foreach ($this->hasTable('customer_admins') ? $this->legacy->table($this->prefix.'customer_admins')->orderBy('customer_id')->orderBy('staff_id')->get() : [] as $row) {
            $account = $this->target('clients', $row->customer_id ?? null);
            $user = $this->target('staff', $row->staff_id ?? null);
            if ($account === null || $user === null) {
                $this->skip('customer_admins', "account manager for customer #{$row->customer_id} has no imported ".($account === null ? 'customer' : 'staff member'));

                continue;
            }
            DB::table('customer_managers')->updateOrInsert(['customer_account_id' => $account, 'user_id' => $user],
                ['assigned_at' => $this->date($row->date_assigned ?? null)]);
        }
    }

    // ----- Projects, milestones and tasks -------------------------------------------------

    private function projects(): void
    {
        $statuses = [1 => 'planning', 2 => 'in_progress', 3 => 'in_progress', 4 => 'completed', 5 => 'completed'];
        foreach ($this->projectStatusNames() as $id => $name) {
            $statuses[$id] ??= match (true) {
                (bool) preg_match('/complete|finished|cancel/i', $name) => 'completed',
                (bool) preg_match('/not started|drawing|estimate|contract|permit/i', $name) => 'planning',
                default => 'in_progress',
            };
        }
        $fields = $this->customFields('projects');
        $scopes = $this->scopesOfWork();
        foreach ($this->rows('projects', 'id') as $row) {
            $account = $this->target('clients', $row->clientid ?? null);
            if ($account === null) {
                $this->skip('projects', "project #{$row->id} has no imported customer");

                continue;
            }
            $projectId = $this->upsert('projects', (int) $row->id, 'projects', [
                'customer_account_id' => $account,
                'name' => $this->clip($row->name ?? '', 255) ?: 'Project '.$row->id,
                'status' => $statuses[(int) ($row->status ?? 1)] ?? 'planning',
                'summary' => $this->clip($this->plain($row->description ?? ''), 60000) ?? '',
                'client_visible' => true,
                'permit_required' => $this->permitRequired($fields[(int) $row->id] ?? []),
                'starts_on' => $this->day($row->start_date ?? null),
                'scope_of_work' => $scopes[(int) $row->id] ?? null,
                'created_at' => $this->date($row->project_created ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
            foreach ($this->rowsWhere('project_members', 'project_id', $row->id) as $member) {
                if ($userId = $this->target('staff', $member->staff_id ?? null)) {
                    DB::table('project_members')->insertOrIgnore(['project_id' => $projectId, 'user_id' => $userId]);
                }
            }
        }

        // Permits and inspections (smart_choice_enterprise_core / sc_admin_fixes permit controls).
        foreach ($this->hasTable('sce_permits') ? $this->rows('sce_permits', 'id') : [] as $row) {
            $project = $this->target('projects', $row->project_id ?? null);
            if ($project === null) {
                $this->skip('sce_permits', "permit #{$row->id} has no imported project");

                continue;
            }
            $stage = ($row->inspection_status ?? null) === 'final_passed' ? 'final_passed' : (string) ($row->status ?? 'planned');
            $stage = array_key_exists($stage, ProjectPermit::STAGES) ? $stage : 'planned';
            $this->upsert('sce_permits', (int) $row->id, 'project_permits', [
                'project_id' => $project,
                'permit_type' => $this->clip($row->permit_type ?? null, 100) ?: 'Permit',
                'permit_number' => $this->clip($row->permit_number ?? null, 100),
                'jurisdiction' => $this->clip($row->jurisdiction ?? null, 191),
                'stage' => $stage,
                'applied_on' => $this->day($row->applied_date ?? null),
                'issued_on' => $this->day($row->issued_date ?? null),
                'expires_on' => $this->day($row->expiration_date ?? null),
                'notes' => $this->plain($row->notes ?? null) ?: null,
                'revision' => 1,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }

        // Change orders from the same legacy page (tblsce_change_orders): draft, or approved with a reference.
        $numbers = [];
        foreach ($this->hasTable('sce_change_orders') ? $this->rows('sce_change_orders', 'id') : [] as $row) {
            $project = $this->target('projects', $row->project_id ?? null);
            if ($project === null) {
                $this->skip('sce_change_orders', "change order #{$row->id} has no imported project");

                continue;
            }
            $existing = $this->target('sce_change_orders', $row->id);
            $numbers[$project] ??= (int) DB::table('project_change_orders')->where('project_id', $project)->when($existing, fn ($query) => $query->where('id', '!=', $existing))->max('number');
            $number = $existing ? (int) DB::table('project_change_orders')->where('id', $existing)->value('number') : ++$numbers[$project];
            $status = strtolower((string) ($row->status ?? 'draft'));
            $approved = $status === 'approved' || filled($row->approval_reference ?? null);
            $this->upsert('sce_change_orders', (int) $row->id, 'project_change_orders', [
                'project_id' => $project,
                'number' => $number,
                'title' => $this->clip($this->plain($row->title ?? null), 180) ?: 'Change order '.$row->id,
                'description' => $this->plain($row->description ?? null) ?: null,
                'amount_cents' => (int) round(((float) ($row->amount ?? 0)) * 100),
                'status' => $approved ? 'approved' : ($status === 'void' || $status === 'cancelled' ? 'void' : 'draft'),
                'approval_reference' => $approved ? ($this->clip($row->approval_reference ?? null, 120) ?: 'Approved in the old CRM') : null,
                'approved_at' => $approved ? ($this->date($row->approved_at ?? null) ?? $this->date($row->updated_at ?? null) ?? $this->date($row->created_at ?? null)) : null,
                'revision' => 1,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }

        foreach ($this->rows('milestones', 'id') as $row) {
            $project = $this->target('projects', $row->project_id ?? null);
            if ($project === null) {
                $this->skip('milestones', "milestone #{$row->id} has no imported project");

                continue;
            }
            $this->upsert('milestones', (int) $row->id, 'project_milestones', [
                'project_id' => $project,
                'name' => $this->clip($row->name ?? '', 180) ?: 'Milestone '.$row->id,
                'due_on' => $this->day($row->due_date ?? null),
                'status' => 'planned',
                'client_visible' => (int) ($row->hide_from_customer ?? 0) !== 1,
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }

    }

    /**
     * Tasks run after sales, agreements, tickets and expenses, so a standalone task (a legacy to-do
     * about a customer, lead, invoice, contract and so on) can be tied to the right customer.
     */
    private function tasks(): void
    {
        $taskStatuses = [1 => 'not_started', 2 => 'review', 3 => 'review', 4 => 'in_progress', 5 => 'completed'];
        $copies = [];
        foreach ($this->rows('tasks', 'id') as $row) {
            $type = (string) ($row->rel_type ?? '');
            $project = $type === 'project' ? $this->target('projects', $row->rel_id ?? null) : null;
            if ($type === 'project' && $project === null) {
                $this->skip('tasks', "task #{$row->id} belongs to project #{$row->rel_id}, which was not imported");

                continue;
            }
            [$account, $lead, $note] = $project === null ? $this->taskLink($type, $row->rel_id ?? null) : [null, null, null];
            $description = $this->clip($this->plain($row->description ?? null), 60000);
            if ($note !== null) {
                $description = trim(($description ?? '')."\n\n".$note);
            }
            $taskId = $this->upsert('tasks', (int) $row->id, 'tasks', [
                'project_id' => $project,
                'created_by' => (int) ($row->is_added_from_contact ?? 0) === 1 ? null : $this->target('staff', $row->addedfrom ?? null),
                'customer_account_id' => $account,
                'lead_id' => $lead,
                'name' => $this->clip($row->name ?? '', 255) ?: 'Task '.$row->id,
                'description' => $description,
                'status' => $taskStatuses[(int) ($row->status ?? 1)] ?? 'not_started',
                'due_on' => $this->day($row->duedate ?? null),
                // Standalone tasks have no portal page, so only project tasks can be shown to customers.
                'client_visible' => $project !== null && (int) ($row->visible_to_client ?? 0) === 1,
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
                'updated_at' => $this->now,
                ...$this->taskRepeat($row),
            ]);
            foreach ($this->rowsWhere('task_assigned', 'taskid', $row->id) as $assigned) {
                if ($userId = $this->target('staff', $assigned->staffid ?? null)) {
                    DB::table('task_assignments')->insertOrIgnore(['task_id' => $taskId, 'user_id' => $userId]);
                }
            }
            if ((int) ($row->is_recurring_from ?? 0) > 0) {
                $copies[$taskId] = (int) $row->is_recurring_from;
            }
            if ($this->hasTable('task_followers')) {
                foreach ($this->rowsWhere('task_followers', 'taskid', $row->id) as $follower) {
                    if ($userId = $this->target('staff', $follower->staffid ?? null)) {
                        DB::table('task_followers')->insertOrIgnore(['task_id' => $taskId, 'user_id' => $userId, 'created_at' => $this->now]);
                    }
                }
            }
        }
        // Copies made by a repeating task point back to it once both are here.
        foreach ($copies as $taskId => $legacyParent) {
            DB::table('tasks')->where('id', $taskId)->update(['recurring_parent_id' => $this->target('tasks', $legacyParent)]);
        }
    }

    /**
     * The legacy repeat rule (recurring, repeat_every, recurring_type, cycles, total_cycles,
     * last_recurring_date). The next copy is one cycle after the last one made, or after the start date.
     *
     * @return array<string, mixed>
     */
    private function taskRepeat(object $row): array
    {
        $every = (int) ($row->repeat_every ?? 0);
        $unit = strtolower(trim((string) ($row->recurring_type ?? '')));
        if ((int) ($row->recurring ?? 0) !== 1 || $every < 1 || $every > 365 || ! in_array($unit, Task::REPEAT_UNITS, true)) {
            return ['repeat_every' => null, 'repeat_unit' => null, 'repeat_cycles' => null, 'repeat_count' => 0, 'next_repeat_on' => null];
        }
        $cycles = (int) ($row->cycles ?? 0) > 0 ? min(500, (int) $row->cycles) : null;
        $count = min(65535, max(0, (int) ($row->total_cycles ?? 0)));
        $from = $this->day($row->last_recurring_date ?? null) ?? $this->day($row->startdate ?? null) ?? $this->day($row->duedate ?? null);
        $task = (new Task)->forceFill(['repeat_every' => $every, 'repeat_unit' => $unit]);
        $next = $from === null || ($cycles !== null && $count >= $cycles) ? null : $task->repeatAfter(CarbonImmutable::parse($from))->toDateString();

        return ['repeat_every' => $every, 'repeat_unit' => $unit, 'repeat_cycles' => $cycles, 'repeat_count' => $count, 'next_repeat_on' => $next];
    }

    /**
     * Customer account, lead and a note for a task that isn't on a project.
     *
     * @return array{0: ?int, 1: ?int, 2: ?string}
     */
    private function taskLink(string $type, mixed $id): array
    {
        $account = fn (string $table, ?int $target) => $target === null ? null : DB::table($table)->where('id', $target)->value('customer_account_id');
        $sources = ['invoice' => 'invoices', 'estimate' => 'estimates', 'contract' => 'contracts', 'proposal' => 'proposals', 'ticket' => 'tickets', 'expense' => 'expenses'];
        $tables = ['invoice' => 'sales_documents', 'estimate' => 'sales_documents', 'contract' => 'agreements', 'proposal' => 'agreements', 'ticket' => 'support_tickets', 'expense' => 'expenses'];

        return match (true) {
            $type === 'customer' => [$this->target('clients', $id), null, null],
            $type === 'lead' => [null, $this->target('leads', $id), null],
            isset($sources[$type]) => [$account($tables[$type], $this->target($sources[$type], $id)), $type === 'proposal'
                ? DB::table('agreements')->where('id', $this->target('proposals', $id) ?? 0)->value('lead_id') : null,
                "From the legacy CRM: this task was about {$type} #{$id}."],
            $type === '' => [null, null, null],
            default => [null, null, "From the legacy CRM: this task was about {$type} #{$id}."],
        };
    }

    // ----- Support ------------------------------------------------------------------------

    /** Support departments, their staff and whether customers may pick them. */
    private function departments(): void
    {
        if (! $this->hasTable('departments')) {
            return;
        }
        foreach ($this->rows('departments', 'departmentid') as $row) {
            $name = $this->clip($row->name ?? null, 80) ?? 'Department '.$row->departmentid;
            // Names are unique here; a legacy duplicate gets its ID added.
            $taken = DB::table('support_departments')->where('name', $name)
                ->where('id', '!=', $this->target('departments', $row->departmentid) ?? 0)->exists();
            $values = [
                'name' => $taken ? $this->clip($name.' ('.$row->departmentid.')', 80) : $name,
                'email' => $this->email($row->email ?? null),
                'hidden_from_customers' => (bool) ($row->hidefromclient ?? false),
                'created_at' => $this->now,
                'updated_at' => $this->now,
            ];
            // The old mailbox settings come along, switched off. The legacy password is encrypted with the
            // old CRM's key, so an administrator types it again before turning email on.
            $existing = $this->target('departments', $row->departmentid);
            $host = $this->clip(trim((string) ($row->host ?? '')), 255);
            if ($host !== null && preg_match('/\A[A-Za-z0-9.-]+\z/', $host)
                && ($existing === null || DB::table('support_departments')->where('id', $existing)->value('imap_host') === null)) {
                $encryption = strtolower(trim((string) ($row->encryption ?? '')));
                $values += [
                    'mail_enabled' => false,
                    'imap_host' => $host,
                    'imap_encryption' => match ($encryption) {
                        'ssl' => 'ssl', 'tls' => 'starttls', default => 'none'
                    },
                    'imap_username' => $this->clip(trim((string) ($row->imap_username ?? '')), 254) ?? $this->email($row->email ?? null),
                    'imap_folder' => $this->clip(trim((string) ($row->folder ?? '')), 120) ?? 'INBOX',
                    'imap_delete_after_import' => (bool) ($row->delete_after_import ?? false),
                ];
            }
            $this->upsert('departments', (int) $row->departmentid, 'support_departments', $values);
        }
        if ($this->hasTable('staff_departments')) {
            foreach ($this->legacy->table($this->prefix.'staff_departments')->get() as $row) {
                $department = $this->target('departments', $row->departmentid ?? null);
                $staff = $this->target('staff', $row->staffid ?? null);
                if ($department && $staff) {
                    DB::table('support_department_user')->insertOrIgnore(['support_department_id' => $department, 'user_id' => $staff]);
                }
            }
        }
    }

    private function tickets(): void
    {
        $statuses = [3 => 'awaiting_customer', 5 => 'closed'];
        $priorityNames = $this->hasTable('tickets_priorities') ? $this->legacy->table($this->prefix.'tickets_priorities')->pluck('name', 'priorityid')->all() : [];
        $priority = function (mixed $id) use ($priorityNames): string {
            $name = Str::lower((string) ($priorityNames[(int) $id] ?? ''));

            return match (true) {
                Str::contains($name, ['urgent', 'emergency']) => 'urgent',
                Str::contains($name, 'high') => 'high',
                Str::contains($name, 'low') => 'low',
                default => 'normal',
            };
        };
        $this->departments();
        foreach ($this->rows('tickets', 'ticketid') as $row) {
            $account = $this->target('clients', $row->userid ?? null);
            $contact = $this->target('contacts', $row->contactid ?? null)
                ?? ($account ? DB::table('users')->where('customer_account_id', $account)->where('role', 'customer')->orderBy('id')->value('id') : null);
            if ($account === null || $contact === null) {
                $this->skip('tickets', "ticket #{$row->ticketid} has no imported customer contact");

                continue;
            }
            $created = $this->date($row->date ?? null) ?? $this->now;
            $assigned = $this->target('staff', $row->assigned ?? null);
            $ticketId = $this->upsert('tickets', (int) $row->ticketid, 'support_tickets', [
                'customer_account_id' => $account,
                'contact_id' => $contact,
                'assigned_to' => $assigned,
                'support_department_id' => $this->target('departments', $row->department ?? null),
                'subject' => $this->clip($row->subject ?? '', 160) ?: 'Ticket '.$row->ticketid,
                'status' => $statuses[(int) ($row->status ?? 1)] ?? 'open',
                'priority' => $priority($row->priority ?? null),
                'created_at' => $created,
                'updated_at' => $this->date($row->lastreply ?? null) ?? $created,
            ]);
            if ($assigned !== null) {
                DB::table('support_ticket_assignees')->insertOrIgnore(['support_ticket_id' => $ticketId, 'user_id' => $assigned]);
            }

            // The opening message lives on the ticket row; replies in ticket_replies. Rebuild the thread each run.
            DB::table('support_replies')->where('support_ticket_id', $ticketId)->delete();
            $fromStaff = (int) ($row->admin ?? 0) > 0;
            DB::table('support_replies')->insert([
                'support_ticket_id' => $ticketId,
                'author_id' => $fromStaff ? $this->target('staff', $row->admin) : $contact,
                'from_staff' => $fromStaff,
                'message' => $this->clip($this->plain($row->message ?? ''), 60000) ?: '(no message)',
                'created_at' => $created, 'updated_at' => $created,
            ]);
            foreach ($this->rowsWhere('ticket_replies', 'ticketid', $row->ticketid) as $reply) {
                $staffReply = (int) ($reply->admin ?? 0) > 0;
                $when = $this->date($reply->date ?? null) ?? $created;
                DB::table('support_replies')->insert([
                    'support_ticket_id' => $ticketId,
                    'author_id' => $staffReply ? $this->target('staff', $reply->admin) : ($this->target('contacts', $reply->contactid ?? null) ?? $contact),
                    'from_staff' => $staffReply,
                    'message' => $this->clip($this->plain($reply->message ?? ''), 60000) ?: '(no message)',
                    'created_at' => $when, 'updated_at' => $when,
                ]);
            }
        }
        $this->ticketAttachments();
    }

    /** uploads/ticket_attachments/{ticketid}/{file}. Kept on the ticket, since replies are rebuilt on every run. */
    private function ticketAttachments(): void
    {
        foreach ($this->rows('ticket_attachments', 'id') as $row) {
            $ticket = $this->target('tickets', $row->ticketid ?? null);
            $name = basename((string) ($row->file_name ?? ''));
            $source = $this->uploads === null || $name === '' ? null : rtrim($this->uploads, '/').'/ticket_attachments/'.(int) $row->ticketid.'/'.$name;
            if ($ticket === null || $source === null || ! is_file($source) || ! is_readable($source)) {
                $this->skip('ticket_attachments', "attachment #{$row->id}: ticket_attachments/{$row->ticketid}/{$name} was not found or its ticket was not imported");

                continue;
            }
            $existing = $this->target('ticket_attachments', $row->id);
            $blob = $existing ? DB::table('support_attachments')->where('id', $existing)->value('blob_id') : (string) Str::uuid();
            if (! $this->dryRun && ! Storage::disk('local')->exists('support-attachments/'.$blob)) {
                $stream = fopen($source, 'rb');
                Storage::disk('local')->writeStream('support-attachments/'.$blob, $stream);
                is_resource($stream) && fclose($stream);
            }
            $this->upsert('ticket_attachments', (int) $row->id, 'support_attachments', [
                'support_ticket_id' => $ticket, 'support_reply_id' => null, 'uploaded_by' => null,
                'name' => Str::limit(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $name) ?? 'Attachment', 180, ''),
                'blob_id' => $blob, 'size' => (int) min(filesize($source), 4294967295),
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Sales --------------------------------------------------------------------------

    private function sales(): void
    {
        $this->taxRates();
        $this->numbering();
        $this->company();
        $this->documents('estimates', 'estimate', fn (int $status) => match ($status) {
            1 => 'draft',
            default => 'published',
        }, 'expirydate');
        $this->documents('invoices', 'invoice', fn (int $status) => match ($status) {
            6 => 'draft',
            5 => 'void',
            default => 'published',
        }, 'duedate');
        if ($this->hasTable('creditnotes')) {
            $this->documents('creditnotes', 'credit_note', fn (int $status) => $status === 3 ? 'void' : 'published', 'duedate');
        }

        // Estimate -> invoice links (a second pass, so it doesn't count rows again).
        foreach ($this->rows('estimates', 'id', count: false) as $row) {
            $estimate = $this->target('estimates', $row->id);
            $invoice = $this->target('invoices', $row->invoiceid ?? null);
            if ($estimate && $invoice) {
                DB::table('sales_documents')->where('id', $invoice)->update(['source_document_id' => $estimate]);
            }
        }

        $methods = ['bank' => 'bank_transfer', 'transfer' => 'bank_transfer', 'card' => 'card', 'stripe' => 'card', 'square' => 'square',
            'check' => 'check', 'cheque' => 'check', 'cash' => 'cash'];
        foreach ($this->rows('invoicepaymentrecords', 'id') as $row) {
            $invoice = $this->target('invoices', $row->invoiceid ?? null);
            if ($invoice === null) {
                $this->skip('invoicepaymentrecords', "payment #{$row->id} has no imported invoice");

                continue;
            }
            $mode = Str::lower((string) ($row->paymentmode ?? '').' '.($row->paymentmethod ?? ''));
            $method = 'other';
            foreach ($methods as $needle => $value) {
                if (str_contains($mode, $needle)) {
                    $method = $value;
                    break;
                }
            }
            $this->upsert('invoicepaymentrecords', (int) $row->id, 'sales_payments', [
                'sales_document_id' => $invoice,
                'amount_cents' => $this->cents($row->amount ?? 0) ?? 0,
                'paid_on' => $this->day($row->date ?? null) ?? $this->now->toDateString(),
                'method' => $method,
                'reference' => $this->clip($row->transactionid ?? null, 120),
                'note' => $this->clip($this->plain($row->note ?? null), 500),
                'recorded_by' => $this->fallbackStaff(),
                'created_at' => $this->date($row->daterecorded ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
        // Credit notes used on invoices become "credit" payments that point back to the credit note.
        foreach ($this->hasTable('credits') ? $this->rows('credits', 'id') : [] as $row) {
            $invoice = $this->target('invoices', $row->invoice_id ?? null);
            $credit = $this->target('creditnotes', $row->credit_id ?? null);
            if ($invoice === null || $credit === null) {
                $this->skip('credits', "credit #{$row->id} has no imported invoice or credit note");

                continue;
            }
            $this->upsert('credits', (int) $row->id, 'sales_payments', [
                'sales_document_id' => $invoice,
                'credit_note_id' => $credit,
                'amount_cents' => $this->cents($row->amount ?? 0) ?? 0,
                'paid_on' => $this->day($row->date ?? null) ?? $this->now->toDateString(),
                'method' => 'credit',
                'reference' => $this->clip(DB::table('sales_documents')->where('id', $credit)->value('number'), 120),
                'recorded_by' => $this->staffId($row->staff_id ?? null),
                'created_at' => $this->date($row->date_applied ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
        foreach (DB::table('legacy_records')->where('source', 'invoices')->pluck('target_id') as $invoice) {
            DB::table('sales_documents')->where('id', $invoice)->update([
                'paid_cents' => (int) DB::table('sales_payments')->where('sales_document_id', $invoice)->whereNull('deleted_at')->sum('amount_cents'),
            ]);
        }
        foreach (DB::table('legacy_records')->where('source', 'creditnotes')->pluck('target_id') as $credit) {
            DB::table('sales_documents')->where('id', $credit)->update([
                'paid_cents' => (int) DB::table('sales_payments')->where('credit_note_id', $credit)->whereNull('deleted_at')->sum('amount_cents'),
            ]);
        }
    }

    /** Legacy tax rates become the list staff pick line taxes from. */
    private function taxRates(): void
    {
        if (! $this->hasTable('taxes')) {
            return;
        }
        foreach ($this->rows('taxes', 'id') as $row) {
            $this->upsert('taxes', (int) $row->id, 'tax_rates', [
                'name' => $this->clip($row->name ?? null, 60) ?? 'Tax '.$row->id,
                'rate_milli' => max(0, min(100000, (int) round(((float) ($row->taxrate ?? 0)) * 1000))),
                'created_at' => $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    /** @var array<string, string> */
    private array $options = [];

    /** Prefixes, next numbers, padding and formats from the legacy finance settings. */
    private function numbering(): void
    {
        if (! $this->hasTable('options')) {
            return;
        }
        $this->options = $this->legacy->table($this->prefix.'options')->whereIn('name', [
            'invoice_prefix', 'next_invoice_number', 'invoice_number_format', 'estimate_prefix', 'next_estimate_number', 'estimate_number_format',
            'credit_note_prefix', 'next_credit_note_number', 'credit_note_number_format', 'number_padding_prefixes',
        ])->pluck('value', 'name')->map(fn ($value) => (string) $value)->all();
        $padding = max(0, min(10, (int) ($this->options['number_padding_prefixes'] ?? 6)));
        foreach (['invoice' => 'invoice', 'estimate' => 'estimate', 'credit_note' => 'credit_note'] as $kind => $key) {
            if (! isset($this->options["next_{$key}_number"]) && ! isset($this->options["{$key}_prefix"])) {
                continue;
            }
            $current = DB::table('document_number_sequences')->where('kind', $kind)->first();
            DB::table('document_number_sequences')->updateOrInsert(['kind' => $kind], [
                'prefix' => $this->clip(preg_replace('/[^A-Za-z0-9#\/._ -]/', '', $this->options["{$key}_prefix"] ?? ($current->prefix ?? '')), 20) ?? '',
                'next_number' => max(1, (int) ($this->options["next_{$key}_number"] ?? ($current->next_number ?? 1))),
                'padding' => $padding,
                'format' => $this->numberFormat($this->options["{$key}_number_format"] ?? null),
                'created_at' => $current->created_at ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    /**
     * Business details and logo from the legacy company settings (uploads/company/{company_logo}).
     * Only empty fields are filled, so details already edited in the new CRM survive a re-run.
     */
    private function company(): void
    {
        if (! $this->hasTable('options')) {
            return;
        }
        $options = $this->legacy->table($this->prefix.'options')->whereIn('name', [
            'companyname', 'invoice_company_address', 'invoice_company_city', 'company_state', 'invoice_company_postal_code',
            'invoice_company_country_code', 'invoice_company_phonenumber', 'company_vat', 'company_logo',
        ])->pluck('value', 'name')->map(fn ($value) => trim((string) $value))->all();
        if (array_filter($options) === []) {
            return;
        }
        $address = $this->address($options['invoice_company_address'] ?? null, $options['invoice_company_city'] ?? null, $options['company_state'] ?? null, $options['invoice_company_postal_code'] ?? null);
        if ($address !== null && filled($options['invoice_company_country_code'] ?? null)) {
            $address .= "\n".$options['invoice_company_country_code'];
        }
        $values = [
            'name' => $this->clip($options['companyname'] ?? null, 150),
            'address' => $address,
            'phone' => $this->clip($options['invoice_company_phonenumber'] ?? null, 60),
            'tax_id' => $this->clip($options['company_vat'] ?? null, 60),
        ];
        $current = DB::table('company_profiles')->where('id', 1)->first();
        $row = ['id' => 1, 'created_at' => $current->created_at ?? $this->now, 'updated_at' => $this->now];
        foreach ($values as $column => $value) {
            $row[$column] = filled($current->{$column} ?? null) ? $current->{$column} : $value;
        }
        if (blank($current->logo_data ?? null) && ($logo = $this->companyLogo($options['company_logo'] ?? ''))) {
            [$row['logo_mime'], $row['logo_data']] = $logo;
        }
        DB::table('company_profiles')->updateOrInsert(['id' => 1], $row);
        $this->count('company_profiles', $current ? 'updated' : 'created');
    }

    /** @return array{0: string, 1: string}|null */
    private function companyLogo(string $file): ?array
    {
        $name = basename($file);
        $path = $this->uploads === null || $name === '' ? null : rtrim($this->uploads, '/').'/company/'.$name;
        if ($path === null || ! is_file($path) || filesize($path) > 300 * 1024) {
            if ($name !== '') {
                $this->skip('options', "company logo company/{$name} was not found in the uploads copy or is over 300 KB");
            }

            return null;
        }
        $bytes = (string) file_get_contents($path);
        $size = @getimagesizefromstring($bytes);
        $mime = $size === false ? null : ([IMAGETYPE_PNG => 'image/png', IMAGETYPE_JPEG => 'image/jpeg'][$size[2]] ?? null);

        return $mime === null ? null : [$mime, base64_encode($bytes)];
    }

    private function numberFormat(mixed $legacy): string
    {
        return [2 => 'year_number', 3 => 'number_yy', 4 => 'number_mm_yy'][(int) $legacy] ?? 'number';
    }

    /**
     * Customer sign-up was on in the old CRM (Perfex allow_registration), so it starts on here too, unless an
     * administrator has already installed or removed the add-on.
     */
    private function customerSignup(): void
    {
        if (! $this->hasTable('options') || (string) $this->legacy->table($this->prefix.'options')->where('name', 'allow_registration')->value('value') !== '1') {
            return;
        }
        if (DB::table('module_installations')->where('module_key', AddonRegistry::CUSTOMER_SIGNUP)->exists()) {
            return;
        }
        DB::table('module_installations')->insert(['module_key' => AddonRegistry::CUSTOMER_SIGNUP, 'installed_at' => $this->now, 'created_at' => $this->now, 'updated_at' => $this->now]);
        $this->warnings[] = 'Customer sign-up was on in the old CRM, so it is on here too: customers can create their own account from /sign-in. Uninstall it under Add-ons if you don\'t want that.';
    }

    /** "Invoice INV-000713", without repeating the word when the legacy prefix already says it ("Invoice|713-11-26"). */
    private function documentTitle(string $kind, string $number): string
    {
        $word = match ($kind) {
            'invoice' => 'Invoice', 'credit_note' => 'Credit note', default => 'Estimate'
        };

        return Str::startsWith(Str::lower($number), Str::lower($word)) ? $number : "{$word} {$number}";
    }

    private function documents(string $table, string $kind, callable $status, string $dueColumn): void
    {
        foreach ($this->rows($table, 'id') as $row) {
            $account = $this->target('clients', $row->clientid ?? null);
            if ($account === null) {
                $this->skip($table, "{$kind} #{$row->id} has no imported customer");

                continue;
            }
            [$items, $extraSubtotal] = $this->items($kind, (int) $row->id);
            $adjustment = $this->cents($row->adjustment ?? 0, true) ?? 0;
            $discount = $this->cents($row->discount_total ?? 0) ?? 0;
            $subtotal = ($this->cents($row->subtotal ?? 0) ?? 0) + $extraSubtotal;
            $tax = $this->cents($row->total_tax ?? 0) ?? 0;
            $base = max(0, $subtotal - $discount);
            $mapped = $status((int) ($row->status ?? 0));
            $issued = $this->day($row->date ?? null);
            // The number as the legacy CRM showed it: its prefix, padding and format (number, year/number, number-YY, number-MM-YY).
            $number = trim(DocumentNumberSequence::format(
                (string) ($row->prefix ?? ''),
                (int) ($row->number ?? $row->id),
                max(0, min(10, (int) ($this->options['number_padding_prefixes'] ?? 6))),
                $this->numberFormat($row->number_format ?? ($this->options["{$kind}_number_format"] ?? null)),
                CarbonImmutable::parse($issued ?? $this->now),
            ));
            $this->upsert($table, (int) $row->id, 'sales_documents', [
                'customer_account_id' => $account,
                'created_by' => $this->staffId($row->addedfrom ?? null),
                'kind' => $kind,
                'status' => $mapped,
                'title' => $this->clip($this->documentTitle($kind, $number), 180),
                'number' => $this->clip($number, 40),
                'public_hash' => $this->clip($row->hash ?? null, 64),
                'notes' => $this->clip($this->plain($row->clientnote ?? null), 3000),
                'items' => json_encode($items === [] ? [['description' => 'Imported total', 'quantity' => 1, 'unit_cents' => $subtotal]] : $items),
                'issue_date' => $issued,
                'due_date' => $this->day($row->{$dueColumn} ?? null),
                'subtotal_cents' => $subtotal,
                'discount_cents' => min($discount, $subtotal),
                'tax_basis_points' => SalesDocument::hasLineTaxes($items) || $base <= 0 ? 0 : min(5000, (int) round($tax * 10000 / $base)),
                'tax_cents' => $tax,
                // The legacy adjustment (added after tax, either sign) keeps its own line.
                'adjustment_cents' => $adjustment,
                'total_cents' => $this->cents($row->total ?? 0) ?? 0,
                'revision' => 1,
                'published_at' => $mapped === 'draft' ? null : ($this->date($row->datecreated ?? null) ?? $this->now),
                'voided_at' => $mapped === 'void' ? $this->now : null,
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    /** @return array{0: list<array<string, mixed>>, 1: int} */
    private function items(string $kind, int $id): array
    {
        $items = [];
        $query = $this->legacy->table($this->prefix.'itemable')->where('rel_type', $kind)->where('rel_id', $id)->orderBy('item_order')->orderBy('id');
        foreach ($query->get() as $item) {
            $quantity = (float) ($item->qty ?? 1);
            $rate = (float) ($item->rate ?? 0);
            $description = trim(($item->description ?? '').(filled($item->long_description ?? null) ? ' — '.$this->plain($item->long_description) : ''));
            $description = Str::limit($description !== '' ? $description : 'Item', 200, '…');
            $taxes = [];
            if ($this->hasTable('item_tax')) {
                foreach ($this->legacy->table($this->prefix.'item_tax')->where('itemid', $item->id)->where('rel_type', $kind)->get() as $tax) {
                    $name = $this->clip($tax->taxname ?? null, 60) ?? 'Tax';
                    $milli = max(0, min(100000, (int) round(((float) ($tax->taxrate ?? 0)) * 1000)));
                    $taxes[$name.'|'.$milli] = ['name' => $name, 'rate_milli' => $milli];
                }
            }
            if (abs($quantity * 100 - round($quantity * 100)) < 0.0001 && $quantity >= 0.01 && $quantity <= 100000) {
                $line = ['description' => $description, 'quantity' => $quantity == floor($quantity) ? (int) $quantity : round($quantity, 2), 'unit_cents' => (int) round($rate * 100)];
            } else {
                // More than two decimals: keep the exact line amount and show the original quantity.
                $label = Str::limit($description, 160, '…').' ('.rtrim(rtrim(number_format($quantity, 4, '.', ''), '0'), '.').' × '.number_format($rate, 2).')';
                $line = ['description' => $label, 'quantity' => 1, 'unit_cents' => (int) round($quantity * $rate * 100)];
            }
            if ($taxes !== []) {
                $line['taxes'] = array_values($taxes);
            }
            $items[] = $line;
        }

        return [array_slice($items, 0, 40), 0];
    }

    // ----- Expenses ---------------------------------------------------------------------

    private function expenses(): void
    {
        if (! $this->hasTable('expenses')) {
            return;
        }
        $taxes = $this->hasTable('taxes') ? $this->legacy->table($this->prefix.'taxes')->pluck('taxrate', 'id')->all() : [];
        $names = $this->hasTable('expenses_categories') ? $this->legacy->table($this->prefix.'expenses_categories')->pluck('name', 'id')->all() : [];
        $categories = ['material' => 'materials', 'labor' => 'labor', 'labour' => 'labor', 'payroll' => 'labor', 'sub' => 'subcontractor', 'equip' => 'equipment',
            'tool' => 'equipment', 'rental' => 'equipment', 'permit' => 'permits', 'fuel' => 'vehicle', 'gas' => 'vehicle', 'vehicle' => 'vehicle', 'truck' => 'vehicle',
            'travel' => 'travel', 'meal' => 'travel', 'office' => 'office', 'rent' => 'office', 'market' => 'marketing', 'advert' => 'marketing', 'software' => 'software', 'subscription' => 'software'];
        foreach ($this->rows('expenses', 'id') as $row) {
            $label = Str::lower((string) ($names[$row->category ?? 0] ?? ''));
            $category = 'other';
            foreach ($categories as $needle => $value) {
                if ($label !== '' && str_contains($label, $needle)) {
                    $category = $value;
                    break;
                }
            }
            $project = $this->target('projects', $row->project_id ?? null);
            // Legacy amounts exclude tax; add the expense's tax rates so the total matches what was paid.
            $rate = (float) ($taxes[$row->tax ?? 0] ?? 0) + (float) ($taxes[$row->tax2 ?? 0] ?? 0);
            $amount = (int) round(($this->cents($row->amount ?? 0) ?? 0) * (1 + $rate / 100));
            $title = $this->plain($row->expense_name ?? null) ?: ($names[$row->category ?? 0] ?? 'Expense');
            $note = trim(implode("\n", array_filter([
                $this->plain($row->note ?? null),
                filled($row->reference_no ?? null) ? 'Reference: '.$row->reference_no : null,
                $label !== '' && $category === 'other' ? 'Legacy category: '.$names[$row->category] : null,
            ])));
            $this->upsert('expenses', (int) $row->id, 'expenses', [
                'category' => $category,
                'title' => $this->clip($title, 160),
                'vendor' => null,
                'amount_cents' => $amount,
                'spent_on' => $this->day($row->date ?? null) ?? $this->now->toDateString(),
                'billable' => (int) ($row->billable ?? 0) === 1,
                'notes' => $note !== '' ? Str::limit($note, 3000, '') : null,
                'customer_account_id' => $this->target('clients', $row->clientid ?? null) ?? $this->projectAccount($project),
                'project_id' => $project,
                'recorded_by' => $this->staffId($row->addedfrom ?? null),
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Subcontractors, suppliers and purchase orders ---------------------------------

    private function purchasing(): void
    {
        $vendor = function (string $source, object $row, array $values): int {
            return $this->upsert($source, (int) $row->id, 'vendors', $values + [
                'created_by' => $this->staffId($row->created_by ?? $row->staff_id ?? null),
                'created_at' => $this->date($row->datecreated ?? $row->created_date ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        };
        $notes = fn (array $lines): ?string => ($text = trim(implode("\n", array_filter($lines, fn ($line) => filled($line))))) !== '' ? Str::limit($text, 3000, '') : null;

        // Smart Source subcontractors (the active add-on) and the older Subcontractors add-on share a shape.
        foreach (['smartsource_subcontractors', 'subcontractors'] as $table) {
            foreach ($this->rows($table, 'id') as $row) {
                $status = Str::lower((string) ($row->status ?? ''));
                $vendor($table, $row, [
                    'type' => 'subcontractor',
                    'name' => $this->clip($row->company ?? null, 160) ?? 'Subcontractor #'.$row->id,
                    'contact_name' => $this->clip($row->contact_name ?? null, 120),
                    'email' => $this->email($row->email ?? null),
                    'phone' => $this->clip($row->phone ?? null, 50),
                    'website' => null,
                    'trade' => $this->clip($row->trade ?? $row->category ?? null, 80),
                    'license_number' => $this->clip($row->license_number ?? null, 80),
                    'insurance_expires_on' => $this->day($row->insurance_expiration ?? null),
                    'address' => $this->address($row->address ?? null, $row->city ?? null, $row->state ?? null, $row->zip ?? null),
                    'notes' => $notes([
                        $this->plain($row->notes ?? null),
                        filled($row->category ?? null) && filled($row->trade ?? null) ? 'Category: '.$row->category : null,
                        filled($row->dbpr_link ?? null) ? 'DBPR licence: '.$row->dbpr_link : null,
                        filled($row->county_license_link ?? null) ? 'County licence: '.$row->county_license_link : null,
                        $status !== '' ? 'Legacy status: '.$row->status : null,
                    ]),
                    'active' => ! Str::contains($status, ['inactive', 'reject', 'declin', 'archiv', 'blacklist', 'do not', 'pend', 'review', 'applic', 'submitted']) && $status !== 'new',
                    'application_status' => $application = match (true) {
                        Str::contains($status, ['reject', 'declin']) => 'rejected',
                        Str::contains($status, 'approv') => 'approved',
                        Str::contains($status, ['pend', 'review', 'applic', 'submitted']) || $status === 'new' => 'pending',
                        default => null,
                    },
                    'applied_at' => $application !== null ? $this->date($row->datecreated ?? null) : null,
                    // Legacy portal access stays on. The old link format can't be kept, so the key is the legacy token when it fits,
                    // otherwise a stable secret derived from the app key (re-running the import keeps the same link).
                    'portal_hash' => (int) ($row->portal_enabled ?? 0) === 1
                        ? (preg_match('/^[A-Za-z0-9]{40}$/', (string) ($row->portal_token ?? '')) === 1 ? (string) $row->portal_token : substr(hash_hmac('sha256', "vendor-portal:{$table}:{$row->id}", (string) config('app.key')), 0, 40))
                        : null,
                ]);
            }
        }
        foreach ($this->rows('suppliers', 'id') as $row) {
            $website = filled($row->website ?? null) && filter_var(trim((string) $row->website), FILTER_VALIDATE_URL) ? $this->clip(trim((string) $row->website), 255) : null;
            $vendor('suppliers', $row, [
                'type' => 'supplier',
                'name' => $this->clip($row->supplier_name ?? null, 160) ?? 'Supplier #'.$row->id,
                'contact_name' => null,
                'email' => $this->email($row->email ?? null),
                'phone' => $this->clip($row->phone ?? null, 50),
                'website' => $website,
                'trade' => $this->clip($row->trade ?? $row->supplier_type ?? null, 80),
                'notes' => $notes([
                    $this->plain($row->short_description ?? null),
                    $this->plain($row->notes ?? null),
                    filled($row->supplier_type ?? null) ? 'Type: '.$row->supplier_type : null,
                    filled($row->registration_url ?? null) ? 'Registration: '.$row->registration_url : null,
                    $website === null && filled($row->website ?? null) ? 'Website: '.$row->website : null,
                ]),
                'active' => true,
            ]);
        }
        foreach ($this->rows('purchasing_hub_vendors', 'id') as $row) {
            $vendor('purchasing_hub_vendors', $row, [
                'type' => Str::contains(Str::lower((string) ($row->trade ?? '')), 'sub') ? 'subcontractor' : 'supplier',
                'name' => $this->clip($row->vendor_name ?? null, 160) ?? 'Vendor #'.$row->id,
                'contact_name' => $this->clip($row->contact_name ?? null, 120),
                'email' => $this->email($row->email ?? null),
                'phone' => $this->clip($row->phone ?? null, 50),
                'trade' => $this->clip($row->trade ?? null, 80),
                'address' => $this->plain($row->address ?? null),
                'notes' => $notes([
                    $this->plain($row->notes ?? null),
                    filled($row->insurance_status ?? null) ? 'Insurance: '.$row->insurance_status : null,
                ]),
                'active' => (int) ($row->is_active ?? 1) === 1,
            ]);
        }

        $items = [];
        if ($this->hasTable('purchasing_hub_document_items')) {
            foreach ($this->legacy->table($this->prefix.'purchasing_hub_document_items')->orderBy('sort_order')->orderBy('id')->get() as $item) {
                if (Str::contains(Str::lower((string) $item->document_type), 'order')) {
                    $items[(int) $item->document_id][] = $item;
                }
            }
        }
        foreach ($this->rows('purchasing_hub_orders', 'id') as $row) {
            $vendorId = $this->target('purchasing_hub_vendors', $row->vendor_id ?? null) ?? $this->missingOrderVendor($row);
            $lines = [];
            foreach ($items[(int) $row->id] ?? [] as $item) {
                $quantity = (float) $item->quantity;
                $description = $this->clip($this->plain($item->description ?? null) ?: ($item->item_code ?? $item->sku ?? 'Item'), 200) ?? 'Item';
                // Whole quantities keep their unit price; fractional ones (2.5 yd) become one line at the legacy line total.
                $lines[] = $quantity >= 1 && floor($quantity) === $quantity
                    ? ['description' => $description, 'quantity' => (int) $quantity, 'unit_cents' => $this->cents($item->unit_price) ?? 0]
                    : ['description' => $this->clip(rtrim(rtrim(number_format($quantity, 4, '.', ''), '0'), '.').' '.($item->unit ?: '×').' '.$description, 200), 'quantity' => 1, 'unit_cents' => $this->cents($item->line_total) ?? 0];
            }
            if ($lines === []) {
                $lines[] = ['description' => 'Order total (no line items in the legacy CRM)', 'quantity' => 1, 'unit_cents' => $this->cents($row->subtotal ?? $row->total ?? 0) ?? 0];
            }
            if (($tax = $this->cents($row->tax_total ?? 0) ?? 0) > 0) {
                $lines[] = ['description' => 'Tax', 'quantity' => 1, 'unit_cents' => $tax];
            }
            $status = Str::lower((string) ($row->status ?? ''));
            $status = match (true) {
                Str::contains($status, 'cancel') || Str::contains($status, 'void') => 'cancelled',
                Str::contains($status, ['receiv', 'complete', 'deliver', 'closed', 'paid']) || (int) ($row->receipt_confirmed ?? 0) === 1 => 'received',
                Str::contains($status, 'draft') || ($status === '' && $row->sent_at === null) => 'draft',
                default => 'sent',
            };
            $project = $this->target('projects', $row->project_id ?? null);
            $this->upsert('purchasing_hub_orders', (int) $row->id, 'purchase_orders', [
                'number' => $this->clip($row->order_number ?? null, 40),
                'vendor_id' => $vendorId,
                'project_id' => $project,
                'title' => $this->clip($row->project_name ?? null, 180) ?? 'Purchase order '.($row->order_number ?? '#'.$row->id),
                'status' => $status,
                'items' => json_encode($lines),
                'total_cents' => array_sum(array_map(fn (array $line): int => $line['quantity'] * $line['unit_cents'], $lines)),
                'ordered_on' => $this->day($row->order_date ?? null),
                'expected_on' => $this->day($row->expected_date ?? null),
                'received_on' => $status === 'received' ? ($this->day($row->receipt_confirmed_at ?? null) ?? $this->day($row->updated_at ?? null)) : null,
                'sent_to' => $this->email($row->sent_to ?? null),
                'last_emailed_at' => $this->email($row->sent_to ?? null) !== null ? $this->date($row->sent_at ?? null) : null,
                'receipt_confirmed_at' => (int) ($row->receipt_confirmed ?? 0) === 1 ? ($this->date($row->receipt_confirmed_at ?? null) ?? $this->date($row->updated_at ?? null) ?? $this->now) : null,
                'receipt_confirmed_by' => (int) ($row->receipt_confirmed ?? 0) === 1 ? $this->clip($row->receipt_confirmed_by ?? null, 120) : null,
                'notes' => $notes([
                    $this->plain($row->notes ?? null),
                    filled($row->shipping_address ?? null) ? 'Ship to: '.$this->plain($row->shipping_address) : null,
                    filled($row->client_name ?? null) && $project === null ? 'Client: '.$row->client_name : null,
                    filled($row->invoice_number ?? null) ? 'Invoice: '.$row->invoice_number : null,
                    filled($row->status ?? null) ? 'Legacy status: '.$row->status : null,
                ]),
                'created_by' => $this->staffId($row->created_by ?? null),
                'revision' => 1,
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }

        // Insurance certificates, W-9s and licences. Older files sit in uploads/{folder}/{id}/, newer ones in {folder}/subcontractor/{id}/.
        foreach (['smartsource_subcontractor_files' => 'smartsource_subcontractors', 'subcontractors_files' => 'subcontractors'] as $table => $folder) {
            foreach ($this->rows($table, 'id') as $row) {
                if (! in_array($row->rel_type ?? 'subcontractor', ['', 'subcontractor'], true)) {
                    $this->skip($table, "file #{$row->id} belongs to a legacy {$row->rel_type}, not to a subcontractor");

                    continue;
                }
                $vendorId = $this->target($folder, $row->rel_id ?? null);
                $name = basename((string) ($row->file_name ?? ''));
                if ($vendorId === null) {
                    $this->skip($table, "file #{$row->id}: its subcontractor was not imported");

                    continue;
                }
                $source = $this->uploads === null || $name === '' ? null : collect(['', 'subcontractor/'])
                    ->map(fn (string $sub): string => rtrim($this->uploads, '/')."/{$folder}/{$sub}".(int) $row->rel_id.'/'.$name)
                    ->first(fn (string $path): bool => is_file($path) && is_readable($path));
                if ($source === null) {
                    $this->skip($table, "file #{$row->id}: {$folder}/{$row->rel_id}/{$name} was not found in the uploads copy");

                    continue;
                }
                $existing = $this->target($table, $row->id);
                $blob = $existing ? DB::table('vendor_files')->where('id', $existing)->value('blob_id') : (string) Str::uuid();
                if (! $this->dryRun && ! Storage::disk('local')->exists('vendor-files/'.$blob)) {
                    $stream = fopen($source, 'rb');
                    Storage::disk('local')->writeStream('vendor-files/'.$blob, $stream);
                    is_resource($stream) && fclose($stream);
                }
                $label = basename((string) ($row->original_file_name ?? '')) ?: $name;
                $this->upsert($table, (int) $row->id, 'vendor_files', [
                    'vendor_id' => $vendorId,
                    'name' => Str::limit(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $label) ?? 'Document', 180, ''),
                    'blob_id' => $blob,
                    'size' => (int) min(filesize($source), 4294967295),
                    'uploaded_by' => $this->staffId($row->staffid ?? null),
                    'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
                    'updated_at' => $this->now,
                ]);
            }
        }
        $this->subcontracts();
        $this->subcontractorProjects();
        $this->vendorQuotesAndBills();
        $this->purchasingItems();
    }

    /** The Purchasing Hub item list. Sales rates and taxes stay with the sales price list; only the purchase price comes here. */
    private function purchasingItems(): void
    {
        foreach ($this->rows('purchasing_hub_items', 'id') as $row) {
            $name = $this->clip($this->plain($row->item_name ?? null), 180);
            if ($name === null) {
                $this->skip('purchasing_hub_items', "item #{$row->id}: it has no name");

                continue;
            }
            $category = trim(implode(' / ', array_filter([trim((string) ($row->category ?? '')), trim((string) ($row->sub_category ?? ''))])));
            $this->upsert('purchasing_hub_items', (int) $row->id, 'purchasing_items', [
                'code' => $this->clip($row->item_code ?? null, 60) ?? $this->clip($row->sku ?? null, 60),
                'name' => $name,
                'description' => $this->clip($this->plain($row->description ?? null), 2000),
                'category' => $this->clip($category, 80),
                'unit' => $this->clip($row->unit_name ?? null, 30),
                'cost_cents' => $this->cents($row->purchase_price ?? 0) ?? 0,
                'active' => (int) ($row->is_active ?? 1) === 1,
                'created_by' => $this->staffId($row->created_by ?? null),
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    /** Purchasing Hub quotes and bills, with any line items kept as text in the notes. A paid amount becomes one payment. */
    private function vendorQuotesAndBills(): void
    {
        $lines = [];
        if ($this->hasTable('purchasing_hub_document_items')) {
            foreach ($this->legacy->table($this->prefix.'purchasing_hub_document_items')->orderBy('sort_order')->orderBy('id')->get() as $item) {
                $type = Str::lower((string) $item->document_type);
                $kind = Str::contains($type, 'quote') ? 'quote' : (Str::contains($type, 'bill') ? 'bill' : null);
                if ($kind !== null) {
                    $quantity = rtrim(rtrim(number_format((float) $item->quantity, 4, '.', ''), '0'), '.');
                    $label = $this->plain($item->description ?? null) ?: ($item->item_code ?? $item->sku ?? 'Item');
                    $lines[$kind][(int) $item->document_id][] = "- {$quantity} ".($item->unit ? $item->unit.' ' : '× ').$label.' = $'.number_format((float) $item->line_total, 2);
                }
            }
        }
        $notes = fn (array $parts): ?string => $this->clip(implode("\n\n", array_filter($parts, fn ($part) => filled($part))), 3000);
        $project = function (mixed $name): ?int {
            $name = trim((string) $name);
            $ids = $name === '' ? [] : DB::table('projects')->whereNull('deleted_at')->where('name', $name)->limit(2)->pluck('id')->all();

            return count($ids) === 1 ? (int) $ids[0] : null;
        };

        foreach ($this->rows('purchasing_hub_quotes', 'id') as $row) {
            $vendor = $this->target('purchasing_hub_vendors', $row->vendor_id ?? null);
            if ($vendor === null) {
                $this->skip('purchasing_hub_quotes', "quote #{$row->id}: its vendor was not imported");

                continue;
            }
            $status = Str::lower((string) ($row->status ?? ''));
            $this->upsert('purchasing_hub_quotes', (int) $row->id, 'vendor_quotes', [
                'number' => $this->clip($row->quote_number ?? null, 60),
                'vendor_id' => $vendor,
                'project_id' => $project($row->project_name ?? null),
                'title' => $this->clip($row->project_name ?? null, 180) ?? 'Quote '.($row->quote_number ?? '#'.$row->id),
                'amount_cents' => $this->cents($row->amount ?? 0) ?? 0,
                'quoted_on' => $this->day($row->quote_date ?? null),
                'status' => match (true) {
                    Str::contains($status, ['accept', 'approv', 'award', 'won']) => 'accepted',
                    Str::contains($status, ['declin', 'reject', 'lost', 'cancel']) => 'declined',
                    default => 'received',
                },
                'notes' => $notes([$this->plain($row->notes ?? null), isset($lines['quote'][(int) $row->id]) ? implode("\n", $lines['quote'][(int) $row->id]) : null,
                    filled($row->status ?? null) ? 'Legacy status: '.$row->status : null]),
                'created_by' => $this->staffId($row->created_by ?? null),
                'revision' => 1,
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }

        foreach ($this->rows('purchasing_hub_bills', 'id') as $row) {
            $vendor = $this->target('purchasing_hub_vendors', $row->vendor_id ?? null);
            if ($vendor === null) {
                $this->skip('purchasing_hub_bills', "bill #{$row->id}: its vendor was not imported");

                continue;
            }
            $amount = $this->cents($row->amount ?? 0) ?? 0;
            $paid = min($amount, $this->cents($row->amount_paid ?? 0) ?? 0);
            $status = Str::lower((string) ($row->status ?? '').' '.($row->payment_status ?? ''));
            if ($paid === 0 && Str::contains($status, 'paid') && ! Str::contains($status, ['unpaid', 'partial'])) {
                $paid = $amount;
            }
            $billed = $this->day($row->bill_date ?? null) ?? $this->day($row->datecreated ?? null) ?? $this->now->toDateString();
            $due = $this->day($row->due_date ?? null);
            $bill = $this->upsert('purchasing_hub_bills', (int) $row->id, 'vendor_bills', [
                'number' => $this->clip($row->bill_number ?? null, 60),
                'vendor_id' => $vendor,
                'project_id' => $project($row->project_name ?? null),
                'title' => $this->clip($row->project_name ?? null, 180) ?? 'Bill '.($row->bill_number ?? '#'.$row->id),
                'amount_cents' => $amount,
                'paid_cents' => $paid,
                'billed_on' => $billed,
                'due_on' => $due !== null && $due >= $billed ? $due : null,
                'voided_at' => Str::contains($status, ['void', 'cancel']) && $paid === 0 ? ($this->date($row->updated_at ?? null) ?? $this->now) : null,
                'notes' => $notes([$this->plain($row->notes ?? null), isset($lines['bill'][(int) $row->id]) ? implode("\n", $lines['bill'][(int) $row->id]) : null,
                    filled($row->status ?? null) ? 'Legacy status: '.$row->status : null]),
                'created_by' => $this->staffId($row->created_by ?? null),
                'revision' => 1,
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
            if ($paid > 0) {
                $this->upsert('purchasing_hub_bill_paid', (int) $row->id, 'vendor_bill_payments', [
                    'vendor_bill_id' => $bill,
                    'amount_cents' => $paid,
                    'paid_on' => $this->day($row->paid_at ?? null) ?? $billed,
                    'method' => 'other',
                    'reference' => 'Paid amount from the old CRM',
                    'recorded_by' => $this->staffId($row->created_by ?? null),
                    'created_at' => $this->now,
                    'updated_at' => $this->now,
                ]);
            }
        }
    }

    /** Smart Source contract templates and contracts, with both signatures when they were drawn. */
    private function subcontracts(): void
    {
        foreach ($this->rows('smartsource_subcontractor_templates', 'id') as $row) {
            $this->upsert('smartsource_subcontractor_templates', (int) $row->id, 'vendor_contract_templates', [
                'name' => $this->clip($row->name ?? null, 120) ?? 'Template '.$row->id,
                'body' => $this->clip($this->plain($row->content ?? null), 60000) ?? '',
                'created_by' => $this->staffId($row->created_by ?? null),
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
        foreach ($this->rows('smartsource_subcontractor_contracts', 'id') as $row) {
            $vendor = $this->target('smartsource_subcontractors', $row->subcontractor_id ?? null);
            if ($vendor === null || (int) ($row->is_trash ?? 0) === 1) {
                $this->skip('smartsource_subcontractor_contracts', "contract #{$row->id}: ".($vendor === null ? 'its subcontractor was not imported' : 'it was in the legacy trash'));

                continue;
            }
            $legacy = Str::lower((string) ($row->status ?? ''));
            $vendorSigned = $this->date($row->subcontractor_signed_at ?? $row->acceptance_date ?? null);
            $status = match (true) {
                $vendorSigned !== null || Str::contains($legacy, ['signed', 'accept', 'active', 'complete']) => 'signed',
                Str::contains($legacy, ['declin', 'reject']) => 'declined',
                Str::contains($legacy, 'cancel') => 'cancelled',
                $legacy === 'draft' || $legacy === '' => 'draft',
                default => 'sent',
            };
            $existing = $this->target('smartsource_subcontractor_contracts', $row->id);
            $hash = $existing ? DB::table('vendor_contracts')->where('id', $existing)->value('public_hash') : null;
            $token = (string) ($row->public_token ?? '');
            $hash ??= preg_match('/\A[A-Za-z0-9]{40}\z/', $token) ? $token : Str::random(40);
            $signer = trim(($row->acceptance_firstname ?? '').' '.($row->acceptance_lastname ?? ''));
            $body = $this->plain($row->content ?? null) ?: $this->plain($row->description ?? null);
            $this->upsert('smartsource_subcontractor_contracts', (int) $row->id, 'vendor_contracts', [
                'vendor_id' => $vendor,
                'project_id' => $this->target('projects', $row->project_id ?? null),
                'template_id' => $this->target('smartsource_subcontractor_templates', $row->template_id ?? null),
                'title' => $this->clip($row->subject ?? null, 180) ?? 'Subcontract '.$row->id,
                'body' => $this->clip($body, 60000) ?? '(No contract text in the old CRM.)',
                'value_cents' => (int) round(max(0, (float) ($row->contract_value ?? 0)) * 100),
                'starts_on' => $this->day($row->start_date ?? null),
                'ends_on' => $this->day($row->end_date ?? null),
                'status' => $status,
                'public_hash' => in_array($status, ['sent', 'signed', 'declined'], true) ? $hash : null,
                'sent_at' => $status === 'draft' ? null : ($this->date($row->email_last_sent_at ?? null) ?? $this->date($row->datecreated ?? null)),
                'last_emailed_at' => $this->date($row->email_last_sent_at ?? null),
                'vendor_signer_name' => $status === 'signed' ? $this->clip($signer !== '' ? $signer : ($row->subcontractor_initials ?? null), 120) : null,
                'vendor_signer_email' => $this->email($row->acceptance_email ?? null),
                'vendor_signer_ip' => $this->clip($row->subcontractor_signed_ip ?? $row->last_ip ?? null, 45),
                'vendor_signature' => $this->drawnSignature($row->subcontractor_signature ?? null),
                'vendor_signed_at' => $status === 'signed' ? ($vendorSigned ?? $this->date($row->signed_date ?? null)) : null,
                'company_signer_name' => filled($row->company_signed_at ?? null) ? $this->clip($row->company_initials ?? null, 120) : null,
                'company_signature' => $this->drawnSignature($row->company_signature ?? null),
                'company_signed_at' => $this->date($row->company_signed_at ?? null),
                'revision' => 1,
                'created_by' => $this->staffId($row->created_by ?? null),
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    /** Which subcontractor worked on which project, with their trade and scope. */
    private function subcontractorProjects(): void
    {
        foreach ($this->rows('smartsource_subcontractor_project_links', 'id') as $row) {
            $vendor = $this->target('smartsource_subcontractors', $row->subcontractor_id ?? null);
            $project = $this->target('projects', $row->project_id ?? null);
            if ($vendor === null || $project === null) {
                $this->skip('smartsource_subcontractor_project_links', "link #{$row->id}: its subcontractor or project was not imported");

                continue;
            }
            $taken = DB::table('project_vendors')->where('project_id', $project)->where('vendor_id', $vendor)
                ->where('id', '!=', $this->target('smartsource_subcontractor_project_links', $row->id) ?? 0)->exists();
            if ($taken) {
                $this->skip('smartsource_subcontractor_project_links', "link #{$row->id}: the subcontractor is already on that project");

                continue;
            }
            $this->upsert('smartsource_subcontractor_project_links', (int) $row->id, 'project_vendors', [
                'project_id' => $project,
                'vendor_id' => $vendor,
                'trade' => $this->clip($row->trade ?? null, 80),
                'scope' => $this->clip($this->plain($row->scope ?? null), 5000),
                'created_by' => $this->staffId($row->created_by ?? null),
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    /** A legacy signature kept only when it is a drawn PNG the new pages can show. */
    private function drawnSignature(mixed $value): ?string
    {
        $value = trim((string) $value);
        if ($value === '') {
            return null;
        }
        try {
            SignatureImage::check($value);

            return $value;
        } catch (ValidationException) {
            return null;
        }
    }

    // ----- Project and task signatures, and their photos -----------------------------------

    /**
     * An order whose vendor row is gone from the legacy CRM still came from someone. Use the vendor
     * the order was emailed to when it was imported, otherwise keep one inactive stand-in per missing
     * vendor so the order and its money aren't lost.
     */
    private function missingOrderVendor(object $row): int
    {
        $sentTo = $this->email($row->sent_to ?? null);
        if ($sentTo !== null && ($match = DB::table('vendors')->where('email', $sentTo)->orderBy('id')->value('id')) !== null) {
            $this->warnings[] = "purchase order #{$row->id}: vendor #".((int) ($row->vendor_id ?? 0))." is missing in the legacy CRM; linked to the vendor it was emailed to ({$sentTo}).";

            return (int) $match;
        }
        $legacyVendor = (int) ($row->vendor_id ?? 0);
        $this->warnings[] = "purchase order #{$row->id}: vendor #{$legacyVendor} is missing in the legacy CRM; filed under an inactive stand-in vendor to rename or merge.";

        // An order with no vendor at all gets its own stand-in, tracked by the order (record IDs can't be negative).
        return $this->upsert($legacyVendor > 0 ? 'purchasing_hub_missing_vendors' : 'purchasing_hub_orders_without_vendor', $legacyVendor > 0 ? $legacyVendor : (int) $row->id, 'vendors', [
            'type' => 'supplier',
            'name' => $sentTo !== null ? "Unknown vendor ({$sentTo})" : ($legacyVendor > 0 ? "Vendor #{$legacyVendor} (missing in the old CRM)" : 'Unknown vendor'),
            'email' => $sentTo,
            'notes' => 'Created by the import: a legacy purchase order pointed at a vendor that no longer exists in the old CRM. Rename this vendor or move its orders.',
            'active' => false,
            'created_by' => $this->fallbackStaff(),
            'created_at' => $this->now,
            'updated_at' => $this->now,
        ]);
    }

    private function signoffs(): void
    {
        $png = fn (mixed $bytes): ?string => is_string($bytes) && $bytes !== '' && ($size = @getimagesizefromstring($bytes)) !== false && $size[2] === IMAGETYPE_PNG
            ? 'data:image/png;base64,'.base64_encode($bytes) : null;
        $person = fn (?int $user): ?string => $user === null ? null : DB::table('users')->where('id', $user)->value('name');

        foreach ($this->rows('project_signatures', 'id') as $row) {
            $project = $this->target('projects', $row->project_id ?? null);
            $file = filled($row->signature_path ?? null) && $this->uploads !== null ? rtrim($this->uploads, '/').'/'.ltrim(str_replace('..', '', (string) $row->signature_path), '/') : null;
            $signature = $png($row->signature_blob ?? null) ?? ($file !== null && is_file($file) ? $png(@file_get_contents($file)) : null);
            if ($project === null || $signature === null) {
                $this->skip('project_signatures', "signature #{$row->id} has no imported project or no readable PNG signature");

                continue;
            }
            $contact = $this->target('contacts', $row->signed_by_contact_id ?? null);
            $this->upsert('project_signatures', (int) $row->id, 'project_signoffs', [
                'project_id' => $project, 'task_id' => null,
                'signed_by' => $contact ?? $this->target('staff', $row->signed_by_staff_id ?? null),
                'signer_role' => $contact !== null ? 'customer' : 'staff',
                'signed_name' => $this->clip($row->signed_name ?? null, 160) ?? 'Signature on file',
                'notes' => $this->plain($row->notes ?? null) ?: null,
                'signature' => $signature, 'signer_ip' => null,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }

        // Task signatures: the signer row holds a data URL, or the image sits in tblsignature_images.
        $images = [];
        if ($this->hasTable('signature_images')) {
            foreach ($this->legacy->table($this->prefix.'signature_images')->orderBy('id')->get() as $image) {
                $images[Str::lower((string) $image->rel_type)][(int) $image->rel_id] ??= $image->data;
            }
        }
        foreach ($this->rows('task_signature_signers', 'id') as $row) {
            if (blank($row->signed_at ?? null)) {
                continue;
            }
            $task = $this->target('tasks', $row->task_id ?? null);
            $project = $task === null ? null : DB::table('tasks')->where('id', $task)->value('project_id');
            $raw = (string) ($row->signature ?? '');
            $signature = str_starts_with($raw, 'data:image/png;base64,') ? $png(base64_decode(substr($raw, 22), true)) : null;
            $signature ??= $png($images['task'][(int) $row->task_id] ?? null);
            if ($project === null || $signature === null) {
                $this->skip('task_signature_signers', "task signature #{$row->id} has no imported task or no readable PNG signature");

                continue;
            }
            $customer = Str::lower((string) ($row->signer_type ?? '')) !== 'staff';
            $user = $customer ? $this->target('contacts', $row->signer_id ?? null) : $this->target('staff', $row->signer_id ?? null);
            $this->upsert('task_signature_signers', (int) $row->id, 'project_signoffs', [
                'project_id' => $project, 'task_id' => $task, 'signed_by' => $user,
                'signer_role' => $customer ? 'customer' : 'staff',
                'signed_name' => $this->clip($person($user), 160) ?? 'Signature on file',
                'notes' => null, 'signature' => $signature, 'signer_ip' => $this->clip($row->ip_address ?? null, 45),
                'created_at' => $this->date($row->signed_at) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }

        // Photos attached to project signatures; the legacy portal showed them to the customer.
        foreach ($this->rows('project_signature_images', 'id') as $row) {
            $project = $this->target('projects', $row->project_id ?? null);
            $source = $this->uploads === null ? null : rtrim($this->uploads, '/').'/'.ltrim(str_replace('..', '', (string) ($row->file_path ?? '')), '/');
            $mime = $source !== null && is_file($source) ? (@getimagesize($source)['mime'] ?? null) : null;
            if ($project === null || ! in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
                $this->skip('project_signature_images', "photo #{$row->id} has no imported project or no readable image");

                continue;
            }
            $existing = $this->target('project_signature_images', $row->id);
            $blob = $existing ? DB::table('project_photos')->where('id', $existing)->value('blob_id') : (string) Str::uuid();
            if (! $this->dryRun && ! Storage::disk('local')->exists('project-photos/'.$blob)) {
                $stream = fopen($source, 'rb');
                Storage::disk('local')->writeStream('project-photos/'.$blob, $stream);
                is_resource($stream) && fclose($stream);
            }
            $this->upsert('project_signature_images', (int) $row->id, 'project_photos', [
                'project_id' => $project, 'task_id' => null,
                'uploaded_by' => $this->target('contacts', $row->uploaded_by_contact_id ?? null) ?? $this->staffId($row->uploaded_by_staff_id ?? null),
                'caption' => $this->clip($row->original_name ?? null, 200), 'blob_id' => $blob, 'mime' => $mime,
                'size' => (int) min(filesize($source), 4294967295), 'customer_visible' => true,
                'created_at' => $this->date($row->uploaded_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Team: payroll details and crew assignments ----------------------------------------

    private function team(): void
    {
        // HR Payroll keeps one row per staff member per month; the latest month is current.
        $latest = [];
        foreach ($this->rows('hrp_employees_value', 'id') as $row) {
            $staff = (int) ($row->staff_id ?? 0);
            if ($staff > 0 && (! isset($latest[$staff]) || (string) $row->month >= (string) $latest[$staff]->month)) {
                $latest[$staff] = $row;
            }
        }
        $secret = fn (mixed $value, int $max): ?string => filled($value) ? Str::limit(trim((string) $value), $max, '') : null;
        foreach ($latest as $staff => $row) {
            $user = $this->target('staff', $staff);
            if ($user === null) {
                $this->skip('hrp_employees_value', "payroll details for staff #{$staff} have no imported staff member");

                continue;
            }
            $contract = array_filter([
                filled($row->probationary_effective ?? null) ? 'Probation from '.$this->day($row->probationary_effective).(filled($row->probationary_expiration ?? null) ? ' to '.$this->day($row->probationary_expiration) : '') : null,
                filled($row->primary_effective ?? null) ? 'Contract from '.$this->day($row->primary_effective).(filled($row->primary_expiration ?? null) ? ' to '.$this->day($row->primary_expiration) : '') : null,
                filled($row->income_tax_rate ?? null) ? 'Income tax rate: '.$row->income_tax_rate : null,
            ]);
            $values = [
                'job_title' => $this->clip($row->job_title ?? null, 120),
                'start_date' => $this->day($row->primary_effective ?? null) ?? $this->day($row->probationary_effective ?? null),
                // Encrypted like the app's own writes, since this goes straight to the table.
                'address' => ($address = $this->plain($row->residential_address ?? null)) ? Crypt::encryptString($address) : null,
                'tax_id' => ($tax = $secret($row->social_security_no ?? null, 40) ?? $secret($row->income_tax_number ?? null, 40)) ? Crypt::encryptString($tax) : null,
                'bank_name' => ($bank = $secret($row->bank_name ?? null, 120)) ? Crypt::encryptString($bank) : null,
                'bank_account' => ($account = $secret($row->account_number ?? null, 40)) ? Crypt::encryptString($account) : null,
                'notes' => $contract === [] ? null : implode("\n", $contract),
                'updated_at' => $this->now,
            ];
            $existing = DB::table('employee_records')->where('user_id', $user)->value('id');
            if ($existing !== null && $this->target('hrp_employees_value', $staff) === null) {
                // Someone already entered details here; keep theirs.
                $this->skip('hrp_employees_value', "staff #{$staff} already has payroll details in the new CRM");

                continue;
            }
            $this->upsert('hrp_employees_value', $staff, 'employee_records', $values + ['user_id' => $user, 'employment_type' => 'employee', 'pay_type' => 'hourly', 'revision' => 1, 'created_at' => $this->now]);
        }

        // Date of birth, marital status, children and social profiles from the staff record.
        foreach ($this->rows('staff', 'staffid') as $row) {
            $user = $this->target('staff', $row->staffid);
            if ($user === null) {
                continue;
            }
            $children = [];
            foreach ((array) json_decode((string) ($row->children_json ?? ''), true) as $child) {
                $name = is_array($child) ? $this->clip($child['name'] ?? null, 80) : null;
                $born = is_array($child) ? $this->day($child['dob'] ?? null) : null;
                if ($name !== null || $born !== null) {
                    $children[] = ['name' => $name, 'birth_date' => $born];
                }
            }
            $marital = strtolower(trim((string) ($row->marital_status ?? '')));
            $values = [
                'birth_date' => $this->day($row->birthday ?? null) ?? $this->day($row->smart_choice_date_of_birth ?? null),
                'marital_status' => in_array($marital, StaffPersonalDetail::MARITAL, true) ? $marital : null,
                'children' => $children === [] ? null : Crypt::encryptString(json_encode(array_slice($children, 0, StaffPersonalDetail::MAX_CHILDREN))),
                'facebook_url' => StaffPersonalDetail::socialUrl('facebook', $this->plain($row->facebook ?? null) ?? $this->plain($row->smart_choice_facebook ?? null)),
                'linkedin_url' => StaffPersonalDetail::socialUrl('linkedin', $this->plain($row->linkedin ?? null) ?? $this->plain($row->smart_choice_linkedin ?? null)),
                'instagram_url' => StaffPersonalDetail::socialUrl('instagram', $this->plain($row->instagram ?? null) ?? $this->plain($row->smart_choice_instagram ?? null)),
                'updated_at' => $this->now,
            ];
            if ($values['birth_date'] === null && $values['marital_status'] === null && $values['children'] === null
                && $values['facebook_url'] === null && $values['linkedin_url'] === null && $values['instagram_url'] === null) {
                continue;
            }
            $existing = DB::table('staff_personal_details')->where('user_id', $user)->first(['id', 'updated_by']);
            if ($existing !== null && ($existing->updated_by !== null || $this->target('staff_personal', $row->staffid) === null)) {
                // The person or HR already saved details here; keep theirs.
                $this->skip('staff_personal', "staff #{$row->staffid} already has personal details in the new CRM");

                continue;
            }
            $this->upsert('staff_personal', (int) $row->staffid, 'staff_personal_details', $values + ['user_id' => $user, 'revision' => 1, 'created_at' => $this->now]);
        }

        // Employee Tracker job assignments become calendar visits with the crew member attending.
        foreach ($this->rows('employees_tracker_assignments', 'id') as $row) {
            $project = $this->target('projects', $row->project_id ?? null);
            $staff = $this->target('staff', $row->staff_id ?? null);
            $start = $this->date($row->scheduled_start ?? null);
            if ($project === null || $staff === null || $start === null) {
                $this->skip('employees_tracker_assignments', "assignment #{$row->id} has no imported project or staff member, or no start time");

                continue;
            }
            $id = $this->upsert('employees_tracker_assignments', (int) $row->id, 'appointments', [
                'title' => $this->clip($row->service_type ?? null, 150) ?? 'Crew visit',
                'starts_at' => $start, 'ends_at' => $start->addHours(2),
                'notes' => $this->plain($row->job_notes ?? null) ?: null,
                'status' => (int) ($row->enabled ?? 1) === 0 ? 'cancelled' : ($start->isPast() ? 'completed' : 'scheduled'),
                'customer_account_id' => $this->projectAccount($project), 'project_id' => $project,
                'client_visible' => (int) ($row->notify_client ?? 0) === 1,
                'service_type' => $this->clip($row->service_type ?? null, 100),
                'notify_client' => (int) ($row->notify_client ?? 0) === 1,
                'created_by' => $staff,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
            DB::table('appointment_attendees')->insertOrIgnore(['appointment_id' => $id, 'user_id' => $staff]);
            // The last "on my way" the legacy tracker sent becomes the visit's crew update.
            if ($sent = $this->date($row->last_notified_at ?? null)) {
                DB::table('appointment_updates')->updateOrInsert(
                    ['appointment_id' => $id, 'kind' => 'on_the_way', 'created_at' => $sent],
                    ['user_id' => $staff, 'eta_minutes' => isset($row->last_eta_minutes) ? max(1, min(480, (int) $row->last_eta_minutes)) : null,
                        'note' => $this->clip($row->last_eta_text ?? null, 500)],
                );
            }
        }
    }

    // ----- Contracts and proposals ---------------------------------------------------------

    /**
     * Contract and proposal templates (tbltemplates). A template that was already imported is left as
     * it is, so changes staff made here survive a second run. Legacy custom field placeholders such as
     * {contracts_down} are renamed to the new ones, such as {contract_down_of_total}.
     */
    private function agreementTemplates(): void
    {
        if (! $this->hasTable('templates')) {
            return;
        }
        $renames = [];
        $slugs = $this->hasTable('customfields') && $this->legacy->getSchemaBuilder()->hasColumn($this->prefix.'customfields', 'slug');
        foreach ($slugs ? $this->legacy->table($this->prefix.'customfields')->whereIn('fieldto', ['contracts', 'proposal', 'customers'])->get(['fieldto', 'name', 'slug']) : [] as $field) {
            $type = ['contracts' => 'contract', 'proposal' => 'proposal', 'customers' => 'customer'][$field->fieldto];
            if (filled($field->slug) && filled(trim((string) $field->name))) {
                $renames['{'.$field->slug.'}'] = '{'.AgreementMerge::customKey($type, trim((string) $field->name)).'}';
            }
        }
        foreach ($this->rows('templates', 'id') as $row) {
            $kind = ['contracts' => 'contract', 'proposals' => 'proposal'][$row->type ?? ''] ?? null;
            if ($kind === null) {
                $this->count('templates', 'skipped');

                continue;
            }
            // A template someone has saved here is theirs now; an untouched one is refreshed (and upgraded to formatted text).
            $existing = $this->target('templates', $row->id);
            if ($existing !== null && DB::table('agreement_templates')->where('id', $existing)->whereNotNull('updated_by')->exists()) {
                $this->count('templates', 'skipped');

                continue;
            }
            $source = strtr((string) ($row->content ?? ''), $renames);
            $text = preg_replace("/\n{3,}/", "\n\n", $this->plain($source) ?? '') ?? '';
            $formatted = $this->documentHtml($source, "template #{$row->id}");
            $this->upsert('templates', (int) $row->id, 'agreement_templates', [
                'kind' => $kind,
                'name' => $this->clip($this->plain($row->name ?? null), 180) ?: 'Template '.$row->id,
                ...($formatted ?? ['content' => $this->clip($text, 60000) ?: '(empty template)', 'content_format' => 'text']),
                'created_by' => $this->target('staff', $row->addedfrom ?? null),
                'updated_by' => null,
                'created_at' => $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    private function agreements(): void
    {
        foreach ($this->hasTable('contracts') ? $this->rows('contracts', 'id') : [] as $row) {
            if ((int) ($row->trash ?? 0) === 1) {
                $this->skip('contracts', "contract #{$row->id} is in the legacy trash");

                continue;
            }
            $account = $this->target('clients', $row->client ?? null);
            if ($account === null) {
                $this->skip('contracts', "contract #{$row->id} has no imported customer");

                continue;
            }
            $signed = (int) ($row->signed ?? 0) === 1 || (int) ($row->marked_as_signed ?? 0) === 1;
            $hidden = (int) ($row->not_visible_to_client ?? 0) === 1;
            $created = $this->date($row->dateadded ?? null) ?? $this->now;
            $content = $this->plain($row->content ?? null);
            $formatted = $this->documentHtml($row->content ?? null, "contract #{$row->id}");
            $this->upsert('contracts', (int) $row->id, 'agreements', [
                'kind' => 'contract',
                'customer_account_id' => $account,
                'created_by' => $this->staffId($row->addedfrom ?? null),
                'title' => $this->clip($this->plain($row->subject ?? null) ?: "Contract {$row->id}", 180),
                ...($formatted ?? ['content' => $content !== null && $content !== '' ? $content : ($this->plain($row->description ?? null) ?: 'Imported from the legacy CRM.'), 'content_format' => 'text']),
                'value_cents' => $this->cents($row->contract_value ?? 0) ?? 0,
                'starts_on' => $this->day($row->datestart ?? null),
                'ends_on' => $this->day($row->dateend ?? null),
                'status' => $signed ? 'accepted' : ($hidden ? 'draft' : 'sent'),
                'sent_at' => $hidden && ! $signed ? null : $created,
                'accepted_at' => $signed ? ($this->date($row->acceptance_date ?? null) ?? $created) : null,
                'signer_name' => $signed ? $this->clip(trim(($row->acceptance_firstname ?? '').' '.($row->acceptance_lastname ?? '')) ?: null, 120) : null,
                'signer_email' => $signed ? $this->email($row->acceptance_email ?? null) : null,
                'signer_ip' => $signed ? $this->clip($row->acceptance_ip ?? null, 45) : null,
                'signature' => $signed ? $this->signatureImage('contracts', (int) $row->id, $row->signature ?? null) : null,
                'public_hash' => $this->clip($row->hash ?? null, 64) ?: Str::random(32),
                'revision' => 1,
                'created_at' => $created,
                'updated_at' => $this->now,
            ]);
        }

        foreach ($this->hasTable('proposals') ? $this->rows('proposals', 'id') : [] as $row) {
            $type = (string) ($row->rel_type ?? '');
            $account = $type === 'customer' ? $this->target('clients', $row->rel_id ?? null) : null;
            $lead = $type === 'lead' ? $this->target('leads', $row->rel_id ?? null) : null;
            if ($account === null && $lead === null) {
                $this->skip('proposals', "proposal #{$row->id} has no imported customer or lead");

                continue;
            }
            $status = match ((int) ($row->status ?? 0)) {
                6 => 'draft',
                2 => 'declined',
                3 => 'accepted',
                default => 'sent',
            };
            [$items] = $this->items('proposal', (int) $row->id);
            $list = implode("\n", array_map(fn (array $item): string => "- {$item['description']} ({$item['quantity']} × ".number_format($item['unit_cents'] / 100, 2).')', $items));
            $content = $this->plain(str_ireplace('{proposal_items}', '<p>'.e($list).'</p>', (string) ($row->content ?? ''))) ?? '';
            if (! str_contains((string) ($row->content ?? ''), '{proposal_items}') && $list !== '') {
                $content = trim($content."\n\nItems\n".$list);
            }
            $listHtml = $list === '' ? '' : '<p>'.nl2br(e($list)).'</p>';
            $source = str_ireplace('{proposal_items}', $listHtml, (string) ($row->content ?? ''));
            if (! str_contains((string) ($row->content ?? ''), '{proposal_items}') && $listHtml !== '') {
                $source .= '<h3>Items</h3>'.$listHtml;
            }
            $formatted = $this->documentHtml($source, "proposal #{$row->id}");
            $created = $this->date($row->datecreated ?? null) ?? $this->now;
            $answered = $this->date($row->acceptance_date ?? null) ?? $created;
            $this->upsert('proposals', (int) $row->id, 'agreements', [
                'kind' => 'proposal',
                'customer_account_id' => $account,
                'lead_id' => $lead,
                'created_by' => $this->staffId($row->addedfrom ?? null),
                'title' => $this->clip($this->plain($row->subject ?? null) ?: "Proposal {$row->id}", 180),
                ...($formatted ?? ['content' => $content !== '' ? $content : 'Imported from the legacy CRM.', 'content_format' => 'text']),
                'value_cents' => $this->cents($row->total ?? 0) ?? 0,
                'valid_until' => $this->day($row->open_till ?? null),
                'status' => $status,
                'sent_at' => $status === 'draft' ? null : $created,
                'accepted_at' => $status === 'accepted' ? $answered : null,
                'declined_at' => $status === 'declined' ? $answered : null,
                'signer_name' => $status === 'accepted' ? $this->clip(trim(($row->acceptance_firstname ?? '').' '.($row->acceptance_lastname ?? '')) ?: null, 120) : null,
                'signer_email' => $status === 'accepted' ? $this->email($row->acceptance_email ?? null) : null,
                'signer_ip' => $status === 'accepted' ? $this->clip($row->acceptance_ip ?? null, 45) : null,
                'signature' => $status === 'accepted' ? $this->signatureImage('proposals', (int) $row->id, $row->signature ?? null) : null,
                'public_hash' => $this->clip($row->hash ?? null, 64) ?: Str::random(32),
                'revision' => 1,
                'created_at' => $created,
                'updated_at' => $this->now,
            ]);
        }

        $this->agreementComments('contract_comments', 'contract_id', 'contracts');
        $this->agreementComments('proposal_comments', 'proposalid', 'proposals');
    }

    /** Legacy comments on contracts and proposals. A staff id of 0 marks a comment the customer wrote. */
    private function agreementComments(string $table, string $column, string $source): void
    {
        if (! $this->hasTable($table)) {
            return;
        }
        foreach ($this->rows($table, 'id') as $row) {
            $agreement = $this->target($source, $row->{$column} ?? null);
            $body = $this->plain($row->content ?? null);
            if ($agreement === null || $body === null || $body === '') {
                $this->skip($table, "comment #{$row->id} is empty or belongs to a {$source} record that was not imported");

                continue;
            }
            $fromCustomer = (int) ($row->staffid ?? 0) === 0;
            $staff = $fromCustomer ? null : $this->target('staff', $row->staffid);
            $created = $this->date($row->dateadded ?? null) ?? $this->now;
            $this->upsert($table, (int) $row->id, 'agreement_comments', [
                'agreement_id' => $agreement,
                'user_id' => $staff,
                'author_name' => $fromCustomer || $staff !== null ? null : 'Former staff',
                'from_customer' => $fromCustomer,
                'body' => $body,
                'created_at' => $created,
                'updated_at' => $created,
            ]);
        }
    }

    /** The legacy CRM keeps signatures as PNG files in uploads/{contracts|proposals}/{id}/. */
    private function signatureImage(string $folder, int $id, mixed $file): ?string
    {
        $name = basename((string) $file);
        $path = $this->uploads === null || $name === '' ? null : rtrim($this->uploads, '/')."/{$folder}/{$id}/{$name}";
        if ($path === null || ! is_file($path) || filesize($path) > 200_000) {
            return null;
        }
        $bytes = (string) file_get_contents($path);
        $size = @getimagesizefromstring($bytes);

        return $size !== false && $size[2] === IMAGETYPE_PNG ? 'data:image/png;base64,'.base64_encode($bytes) : null;
    }

    // ----- Files --------------------------------------------------------------------------

    private function files(): void
    {
        $this->projectFiles();
        if (! $this->hasTable('files')) {
            return;
        }
        // Legacy upload folders, and where each kind of attachment lives here.
        $folders = ['customer' => 'clients', 'project' => 'projects', 'task' => 'tasks', 'contract' => 'contracts', 'proposal' => 'proposals',
            'estimate' => 'estimates', 'invoice' => 'invoices', 'credit_note' => 'credit_notes', 'expense' => 'expenses'];
        foreach ($this->rows('files', 'id') as $row) {
            $type = (string) ($row->rel_type ?? '');
            $link = $this->fileLink($type, $row->rel_id ?? null);
            if ($link === null) {
                $this->skip('files', "file #{$row->id} ({$type}) is not attached to an imported customer, project, task, contract, proposal, estimate, invoice or expense");

                continue;
            }
            $account = $link['customer_account_id'];
            $cloud = null;
            if (filled($row->external ?? null) || filled($row->external_link ?? null)) {
                $cloud = CustomerFile::cloudLink($row->external_link ?? null);
                if ($cloud === null) {
                    $this->skip('files', "file #{$row->id} is a {$row->external} link, not a stored file");

                    continue;
                }
            }
            $name = basename((string) ($row->file_name ?? ''));
            $source = $this->uploads === null ? null : rtrim($this->uploads, '/').'/'.$folders[$type].'/'.(int) $row->rel_id.'/'.$name;
            if ($cloud === null && ($source === null || $name === '' || ! is_file($source) || ! is_readable($source))) {
                $this->skip('files', "file #{$row->id}: {$folders[$type]}/{$row->rel_id}/{$name} was not found in the uploads copy");

                continue;
            }

            $existing = $this->target('files', $row->id);
            $blob = $existing ? DB::table('customer_files')->where('id', $existing)->value('blob_id') : (string) Str::uuid();
            if ($cloud === null && ! $this->dryRun && ! Storage::disk('local')->exists('customer-files/'.$blob)) {
                $stream = fopen($source, 'rb');
                Storage::disk('local')->writeStream('customer-files/'.$blob, $stream);
                is_resource($stream) && fclose($stream);
            }
            $contact = $this->target('contacts', $row->contact_id ?? null);
            // A customer's own files reached only the contacts ticked on each file, never the whole account.
            $picked = $type === 'customer' && $this->hasTable('shared_customer_files');
            $file = $this->upsert('files', (int) $row->id, 'customer_files', $link + [
                'customer_account_id' => $account,
                'uploaded_by' => $contact ?? $this->target('staff', $row->staffid ?? null) ?? $this->fallbackStaff(),
                'name' => Str::limit(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', $name) ?? 'Document', 180, ''),
                'blob_id' => $blob,
                'size' => $cloud !== null ? 0 : (int) min(filesize($source), 4294967295),
                'link_url' => $cloud,
                'customer_visible' => ! $picked && ($contact !== null || (int) ($row->visible_to_customer ?? 0) === 1),
                'customer_upload' => $contact !== null,
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
            if ($picked) {
                DB::table('customer_file_contacts')->where('customer_file_id', $file)->delete();
                foreach ((int) ($row->visible_to_customer ?? 0) === 1 ? $this->rowsWhere('shared_customer_files', 'file_id', $row->id) : [] as $share) {
                    if ($person = $this->target('contacts', $share->contact_id)) {
                        DB::table('customer_file_contacts')->insertOrIgnore(['customer_file_id' => $file, 'user_id' => $person]);
                    }
                }
            }
        }
    }

    /**
     * Where a legacy attachment belongs: its customer account (null only for an expense with no
     * customer) and the project, task's project, contract or proposal, sales document or expense.
     *
     * @return array{customer_account_id: ?int, project_id: ?int, agreement_id: ?int, sales_document_id: ?int, expense_id: ?int}|null
     */
    private function fileLink(string $type, mixed $id): ?array
    {
        $link = ['customer_account_id' => null, 'project_id' => null, 'agreement_id' => null, 'sales_document_id' => null, 'expense_id' => null];
        $account = fn (string $table, int $target) => DB::table($table)->where('id', $target)->value('customer_account_id');
        switch ($type) {
            case 'customer':
                $link['customer_account_id'] = $this->target('clients', $id);
                break;
            case 'project':
            case 'task':
                $project = $type === 'project' ? $this->target('projects', $id)
                    : DB::table('tasks')->where('id', $this->target('tasks', $id) ?? 0)->value('project_id');
                if ($project === null && $type === 'task') {
                    // A standalone task's files go to the customer it was about, if any.
                    $link['customer_account_id'] = DB::table('tasks')->where('id', $this->target('tasks', $id) ?? 0)->value('customer_account_id');
                    break;
                }
                $link['project_id'] = $project;
                $link['customer_account_id'] = $this->projectAccount($project);
                break;
            case 'contract':
            case 'proposal':
                if ($target = $this->target($type.'s', $id)) {
                    $link['agreement_id'] = $target;
                    $link['customer_account_id'] = $account('agreements', $target);
                }
                break;
            case 'estimate':
            case 'invoice':
            case 'credit_note':
                if ($target = $this->target($type === 'credit_note' ? 'creditnotes' : $type.'s', $id)) {
                    $link['sales_document_id'] = $target;
                    $link['customer_account_id'] = $account('sales_documents', $target);
                }
                break;
            case 'expense':
                if ($target = $this->target('expenses', $id)) {
                    // A receipt: kept even when the expense has no customer.
                    $link['expense_id'] = $target;
                    $link['customer_account_id'] = $account('expenses', $target);

                    return $link;
                }
                break;
        }

        return $link['customer_account_id'] === null ? null : $link;
    }

    private function projectAccount(?int $project): ?int
    {
        return $project === null ? null : DB::table('projects')->where('id', $project)->value('customer_account_id');
    }

    /** Lists legacy data with no home here yet, so nobody assumes it came across. */
    // ----- Knowledge base -----------------------------------------------------------------

    /**
     * Knowledge base groups and articles. Slugs are kept, so the legacy /knowledge-base/article/{slug}
     * links keep working; bodies are cleaned with SafeHtml; view counts come from tblviews_tracking.
     */
    private function knowledgeBase(): void
    {
        if (! $this->hasTable('knowledge_base_groups') || ! $this->hasTable('knowledge_base')) {
            return;
        }
        foreach ($this->rows('knowledge_base_groups', 'groupid') as $row) {
            $existing = $this->target('knowledge_base_groups', $row->groupid);
            $name = $this->clip($row->name ?? null, 150) ?? 'Group '.$row->groupid;
            if (DB::table('knowledge_base_groups')->where('name', $name)->where('id', '!=', $existing ?? 0)->exists()) {
                $name = $this->clip($name, 140).' ('.$row->groupid.')';
            }
            $slug = $this->kbSlug('knowledge_base_groups', $row->group_slug ?? null, $name, (int) $row->groupid, $existing, 160);
            $color = is_string($row->color ?? null) && preg_match('/^#[0-9a-fA-F]{6}$/', $row->color) ? strtolower($row->color) : null;
            $this->upsert('knowledge_base_groups', (int) $row->groupid, 'knowledge_base_groups', [
                'name' => $name,
                'slug' => $slug,
                'description' => $this->clip($this->plain($row->description ?? null), 2000) ?: null,
                'color' => $color,
                'position' => max(0, (int) ($row->group_order ?? 0)),
                'active' => (bool) ($row->active ?? true),
                'created_at' => $this->now,
                'updated_at' => $this->now,
            ]);
        }

        $views = $this->hasTable('views_tracking')
            ? $this->legacy->table($this->prefix.'views_tracking')->where('rel_type', 'kb_article')
                ->selectRaw('rel_id, count(*) as total')->groupBy('rel_id')->pluck('total', 'rel_id')
            : collect();
        foreach ($this->rows('knowledge_base', 'articleid') as $row) {
            $group = $this->target('knowledge_base_groups', $row->articlegroup ?? null);
            if ($group === null) {
                $this->skip('knowledge_base', "article #{$row->articleid} has no imported group");

                continue;
            }
            $existing = $this->target('knowledge_base', $row->articleid);
            $subject = $this->clip($this->plain($row->subject ?? null), 191) ?: 'Article '.$row->articleid;
            $this->upsert('knowledge_base', (int) $row->articleid, 'knowledge_base_articles', [
                'knowledge_base_group_id' => $group,
                'subject' => $subject,
                'slug' => $this->kbSlug('knowledge_base_articles', $row->slug ?? null, $subject, (int) $row->articleid, $existing, 191),
                'body' => SafeHtml::clean($this->localImages((string) ($row->description ?? ''), "help article #{$row->articleid}")),
                'active' => (bool) ($row->active ?? true),
                'staff_only' => (bool) ($row->staff_article ?? false),
                'position' => max(0, (int) ($row->article_order ?? 0)),
                'views' => (int) ($views[$row->articleid] ?? 0),
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Price list ---------------------------------------------------------------------

    /**
     * Saved items (tblitems) and their groups. The name, details, unit and rate come across;
     * legacy item taxes don't (two items had one), so staff pick taxes on the document as usual.
     */
    private function priceList(): void
    {
        if (! $this->hasTable('items')) {
            return;
        }
        if ($this->hasTable('items_groups')) {
            foreach ($this->rows('items_groups', 'id') as $row) {
                $name = $this->clip(preg_replace('/\s+/u', ' ', trim((string) ($row->name ?? ''))), 120) ?: 'Group '.$row->id;
                $existing = $this->target('items_groups', $row->id);
                if (DB::table('sales_item_groups')->where('name', $name)->where('id', '!=', $existing ?? 0)->exists()) {
                    $name = $this->clip($name, 110).' ('.$row->id.')';
                }
                $this->upsert('items_groups', (int) $row->id, 'sales_item_groups', ['name' => $name, 'created_at' => $this->now, 'updated_at' => $this->now]);
            }
            $this->loadMap();
        }
        foreach ($this->rows('items', 'id') as $row) {
            $description = $this->clip(preg_replace('/\s+/u', ' ', (string) $this->plain($row->description ?? null)), 200);
            $details = trim(preg_replace("/[ \t]+/u", ' ', (string) $this->plain($row->long_description ?? null)));
            if (! $description) {
                $description = $this->clip(strtok($details, "\n") ?: '', 200);
            }
            if (! $description) {
                $this->skip('items', "price list item #{$row->id} has no name");

                continue;
            }
            $this->upsert('items', (int) $row->id, 'sales_items', [
                'sales_item_group_id' => $this->target('items_groups', $row->group_id ?? null),
                'description' => $description,
                'long_description' => $details !== '' && $details !== $description ? $this->clip($details, 2000) : null,
                'unit' => $this->clip(rtrim(trim((string) ($row->unit ?? '')), '.'), 40) ?: null,
                'rate_cents' => max(0, $this->cents($row->rate ?? 0) ?? 0),
                'active' => true,
                'created_at' => $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Saved ticket replies -----------------------------------------------------------

    /** Predefined ticket replies, turned from HTML into the plain text ticket replies use. */
    private function predefinedReplies(): void
    {
        if (! $this->hasTable('tickets_predefined_replies')) {
            return;
        }
        foreach ($this->rows('tickets_predefined_replies', 'id') as $row) {
            $message = SafeHtml::lines($row->message ?? '');
            if ($message === '') {
                $this->skip('tickets_predefined_replies', "saved reply #{$row->id} has no text");

                continue;
            }
            if (mb_strlen($message) > 10000) {
                $this->warnings[] = "Saved reply #{$row->id} was longer than a ticket reply allows and was shortened.";
                $message = rtrim(mb_substr($message, 0, 9999)).'…';
            }
            $this->upsert('tickets_predefined_replies', (int) $row->id, 'support_predefined_replies', [
                'name' => $this->clip(preg_replace('/\s+/u', ' ', (string) $this->plain($row->name ?? null)), 191) ?: 'Saved reply '.$row->id,
                'message' => $message,
                'created_at' => $this->now,
                'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Announcements ------------------------------------------------------------------

    /**
     * Announcements and who dismissed them. The legacy author is a stored name, kept as is.
     * Legacy rows repeat a dismissal each time it was clicked; one per person is kept.
     */
    private function announcements(): void
    {
        if (! $this->hasTable('announcements')) {
            return;
        }
        foreach ($this->rows('announcements', 'announcementid') as $row) {
            $message = SafeHtml::clean((string) ($row->message ?? ''));
            $this->upsert('announcements', (int) $row->announcementid, 'announcements', [
                'name' => $this->clip($this->plain($row->name ?? null), 191) ?: 'Announcement '.$row->announcementid,
                'message' => $message !== '' ? $message : '<p></p>',
                'show_to_staff' => (bool) ($row->showtostaff ?? false),
                'show_to_customers' => (bool) ($row->showtousers ?? false),
                'show_author' => (bool) ($row->showname ?? false),
                'author_name' => $this->clip(preg_replace('/\s+/u', ' ', (string) $this->plain($row->userid ?? null)), 150) ?: null,
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
                'updated_at' => $this->date($row->dateadded ?? null) ?? $this->now,
            ]);
        }
        $this->loadMap();
        if (! $this->hasTable('dismissed_announcements')) {
            return;
        }
        $orphans = 0;
        foreach ($this->rows('dismissed_announcements', 'dismissedannouncementid') as $row) {
            $announcement = $this->target('announcements', $row->announcementid ?? null);
            $user = $this->target((int) ($row->staff ?? 0) === 1 ? 'staff' : 'contacts', $row->userid ?? null);
            if ($announcement === null || $user === null) {
                $this->count('dismissed_announcements', 'skipped');
                $orphans++;

                continue;
            }
            $added = DB::table('announcement_dismissals')->insertOrIgnore(['announcement_id' => $announcement, 'user_id' => $user, 'created_at' => $this->now]);
            $this->count('dismissed_announcements', $added > 0 ? 'created' : 'updated');
        }
        if ($orphans > 0) {
            $this->warnings[] = "{$orphans} announcement dismissals belong to an announcement or person that wasn't imported; skipped.";
        }
    }

    // ----- Training manuals ---------------------------------------------------------------

    /**
     * The training_manual module: books (tblwiki_books) and articles (tblwiki_articles). A book
     * assigned to all staff stays open to everyone; one assigned to roles gets the staff who
     * held those roles as readers, and one assigned to specific staff gets those people. Books
     * in the customer area are shown to customers, who read their customer-portal articles.
     * Videos become links (the cleaner drops video players other than YouTube and Vimeo), and
     * mind maps, which have no text, are skipped. Staff who could create, edit or delete
     * training books or articles get training.manage. Readers are only ever added.
     */
    private function training(): void
    {
        if (! $this->hasTable('wiki_books') || ! $this->hasTable('wiki_articles')) {
            return;
        }
        $roles = $this->legacy->table($this->prefix.'staff')->get(['staffid', 'role'])
            ->groupBy(fn ($row) => (int) ($row->role ?? 0))->map(fn ($rows) => $rows->pluck('staffid')->map(fn ($id) => (int) $id)->all());

        foreach ($this->rows('wiki_books', 'id') as $row) {
            $assign = (string) ($row->assign_type ?? '');
            $book = $this->upsert('wiki_books', (int) $row->id, 'training_books', [
                'name' => $this->clip($this->plain($row->name ?? null), 191) ?: 'Book '.$row->id,
                'description' => $this->clip($this->plain($row->short_description ?? null), 2000),
                'everyone' => $assign === 'all_staff',
                'customer_visible' => (bool) ($row->customer_visible ?? false) || ($row->area_type ?? '') === 'customer',
                'position' => 0,
                'created_by' => $this->target('staff', $row->author_id ?? null) ?? $this->target('staff', $row->created_by ?? null),
                'updated_by' => $this->target('staff', $row->updated_by ?? null),
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now,
                'updated_at' => $this->date($row->updated_at ?? null) ?? $this->now,
            ]);
            $legacyStaff = [];
            foreach (array_filter(array_map('trim', explode(',', (string) ($row->assign_ids ?? '')))) as $entry) {
                if ($assign === 'roles' && preg_match('/^role_(\d+)$/', $entry, $match)) {
                    array_push($legacyStaff, ...($roles[(int) $match[1]] ?? []));
                } elseif ($assign === 'specific_staff' && preg_match('/(\d+)$/', $entry, $match)) {
                    $legacyStaff[] = (int) $match[1];
                }
            }
            $members = array_values(array_unique(array_filter(array_map(fn (int $id) => $this->target('staff', $id), $legacyStaff))));
            if ($members !== []) {
                DB::table('training_book_members')->insertOrIgnore(array_map(fn (int $user) => ['training_book_id' => $book, 'user_id' => $user], $members));
            }
        }
        $this->loadMap();

        foreach ($this->rows('wiki_articles', 'id') as $row) {
            $book = $this->target('wiki_books', $row->book_id ?? null);
            if ($book === null) {
                $this->skip('wiki_articles', "Training article #{$row->id} has no imported book; skipped.");

                continue;
            }
            $html = preg_replace_callback('/<video\b[^>]*>(.*?)<\/video>/is', function (array $match): string {
                return preg_match('/<source\b[^>]*\bsrc\s*=\s*(["\'])(https:[^"\']+)\1/i', $match[1], $source)
                    ? '<p><a href="'.$source[2].'">Watch the video</a></p>' : '';
            }, (string) ($row->content ?? '')) ?? '';
            $body = SafeHtml::clean($this->localImages($html, "training article #{$row->id}"));
            if (SafeHtml::text($body) === '' && ! str_contains($body, '<img') && ! str_contains($body, '<iframe')) {
                $this->skip('wiki_articles', "Training article #{$row->id} has no text (a mind map or empty article); skipped.");

                continue;
            }
            $this->upsert('wiki_articles', (int) $row->id, 'training_articles', [
                'training_book_id' => $book,
                'title' => $this->clip($this->plain($row->title ?? null), 191) ?: 'Article '.$row->id,
                'summary' => $this->clip($this->plain($row->description ?? null), 500),
                'body' => $body,
                'for_customers' => ($row->audience ?? '') === 'customer_portal',
                'published' => (bool) ($row->is_publish ?? false),
                'views' => max(0, (int) ($row->view_counter ?? 0)),
                'position' => (int) $row->id,
                'created_by' => $this->target('staff', $row->author_id ?? null) ?? $this->target('staff', $row->created_by ?? null),
                'updated_by' => $this->target('staff', $row->updated_by ?? null),
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now,
                'updated_at' => $this->date($row->updated_at ?? null) ?? $this->now,
            ]);
        }

        if ($this->hasTable('staff_permissions')) {
            $managers = $this->legacy->table($this->prefix.'staff_permissions')
                ->whereIn('feature', ['training_manual_books', 'training_manual_articles'])->whereIn('capability', ['create', 'edit', 'delete'])
                ->distinct()->pluck('staff_id');
            foreach ($managers as $legacyId) {
                $staff = DB::table('users')->where('id', $this->target('staff', $legacyId) ?? 0)->where('role', 'staff')->first(['id', 'permissions']);
                if ($staff === null) {
                    continue;
                }
                $user = (int) $staff->id;
                $grants = json_decode((string) $staff->permissions, true) ?: [];
                if (! in_array(Permissions::TRAINING_MANAGE, $grants, true)) {
                    $grants[] = Permissions::TRAINING_MANAGE;
                    DB::table('users')->where('id', $user)->update(['permissions' => json_encode(array_values($grants))]);
                }
            }
        }
    }

    /** The legacy slug when it is usable and free here, otherwise one made from the name. */
    private function kbSlug(string $table, mixed $legacy, string $name, int $legacyId, ?int $existing, int $max): string
    {
        $slug = is_string($legacy) ? strtolower(trim($legacy)) : '';
        $free = fn (string $candidate): bool => ! DB::table($table)->where('slug', $candidate)->where('id', '!=', $existing ?? 0)->exists();
        if ($slug !== '' && strlen($slug) <= $max && preg_match('/^[a-z0-9-]+$/', $slug) && $free($slug)) {
            return $slug;
        }
        $made = Str::limit(Str::slug($slug !== '' ? $slug : $name), $max - 12, '') ?: 'item';

        return $free($made) ? $made : $made.'-'.$legacyId;
    }

    private function notImported(): void
    {
        $later = [
            'hrp_payslips' => 'payslips',
            'sc_payment_notification_ledger' => 'payment notification log entries',
            'call_logs' => 'call log entries',
            'lead_manager_missed_calls' => 'missed-call alerts from the lead manager',
            'acc_banking_rules' => 'accounting bank-feed rules',
        ];
        foreach ($later as $table => $label) {
            if ($this->hasTable($table) && ($count = $this->legacy->table($this->prefix.$table)->count()) > 0) {
                $this->notImported[] = "{$count} legacy {$label} are not imported yet (no matching feature in the new CRM).";
            }
        }
        if ($this->hasTable('acc_account_history') && ($count = $this->legacy->table($this->prefix.'acc_account_history')->count()) > 0) {
            $this->notImported[] = "{$count} legacy accounting postings were not copied: the ledger posts every imported invoice, credit note, payment and expense again with the same rules.";
        }
        // The legacy module never held any of these; the new CRM has its own, which start empty.
        foreach (['acc_reconciles' => 'bank reconciliations', 'acc_budgets' => 'accounting budgets', 'acc_checks' => 'printed checks'] as $table => $label) {
            if ($this->hasTable($table) && ($count = $this->legacy->table($this->prefix.$table)->count()) > 0) {
                $this->notImported[] = "{$count} legacy {$label} are not imported; enter them again in the new CRM's Accounting pages.";
            }
        }
        foreach (['acc_journal_entries' => 'journal entries', 'acc_transfers' => 'transfers'] as $table => $label) {
            if ($this->hasTable($table) && ($count = $this->legacy->table($this->prefix.$table)->count()) > 0) {
                $this->notImported[] = "{$count} legacy accounting {$label} are not imported yet; add them as journal entries.";
            }
        }
        // The HR Payroll module's own settings only matter with payslips; Smart Choice never made one.
        $settings = array_sum(array_map(fn (string $table): int => $this->hasTable($table) ? $this->legacy->table($this->prefix.$table)->count() : 0,
            ['hrp_payroll_columns', 'hrp_payslip_templates', 'hrp_payslip_pdf_templates', 'payroll_table']));
        if ($settings > 0) {
            $this->notImported[] = "{$settings} legacy HR Payroll settings (payroll columns, payslip templates and layouts, payroll runs) are not imported: they are the module's stock setup, with no pay figures in them.";
        }
        if ($this->hasTable('notes') && ($count = $this->legacy->table($this->prefix.'notes')->whereNotIn('rel_type', ['lead', 'customer', 'project', 'staff', ...self::PERSONAL_NOTES])->count()) > 0) {
            $this->notImported[] = "{$count} legacy notes on other kinds of records are not imported yet (no matching feature in the new CRM).";
        }
    }

    // ----- Custom fields ------------------------------------------------------------------

    /**
     * Custom field values on everything except leads, which keep theirs on the lead. Only fields with
     * something filled in come across. Once a field exists here, its name, order and who sees it belong
     * to the administrator, so a repeat import never shows customers a field that was hidden from them.
     */
    /**
     * History of leads (tbllead_activity_log) and of estimates and invoices (tblsales_activity), shown
     * in the History panel. Entries are matched by their legacy id, so a repeat run updates them.
     */
    private function history(): void
    {
        foreach (['lead_activity_log' => 'lead', 'sales_activity' => null] as $table => $fixed) {
            foreach ($this->rows($table, 'id') as $row) {
                $type = $fixed ?? (string) ($row->rel_type ?? '');
                $source = ['lead' => 'leads', 'estimate' => 'estimates', 'invoice' => 'invoices'][$type] ?? null;
                $record = $source === null ? null : $this->target($source, $fixed ? ($row->leadid ?? null) : ($row->rel_id ?? null));
                $id = $fixed ? ($row->leadid ?? '') : ($row->rel_id ?? '');
                if ($record === null) {
                    $this->skip($table, "history entry #{$row->id} on {$type} #{$id}: the {$type} was not imported");

                    continue;
                }
                $name = trim(preg_replace('/\s+/', ' ', (string) ($row->full_name ?? '')) ?? '');
                $user = is_numeric($row->staffid ?? null) ? $this->target('staff', $row->staffid) : null;
                $actor = match (true) {
                    $user !== null => null,
                    $name === '[CRON]' => RecordActivity::AUTOMATIC,
                    $name === '' => RecordActivity::CUSTOMER,
                    default => $name,
                };
                $this->upsert($table, (int) $row->id, 'record_activities', [
                    'record_type' => $type,
                    'record_id' => $record,
                    'user_id' => $user,
                    'actor_name' => $actor === null ? null : Str::limit($actor, 97),
                    'action' => 'legacy',
                    'summary' => Str::limit($this->historySummary($row, $type), 297),
                    'created_at' => $this->date($row->date ?? null) ?? $this->now,
                ]);
            }
        }
    }

    /** When customers opened their documents (tblviews_tracking; help article views are counted on the article). Addresses are not copied. */
    private function customerViews(): void
    {
        if (! $this->hasTable('views_tracking')) {
            return;
        }
        $sources = ['invoice' => 'invoices', 'estimate' => 'estimates', 'proposal' => 'proposals', 'contract' => 'contracts'];
        foreach ($this->legacy->table($this->prefix.'views_tracking')->whereIn('rel_type', array_keys($sources))->orderBy('id')->get(['id', 'rel_type', 'rel_id', 'date']) as $row) {
            $this->count('views_tracking', 'read');
            $record = $this->target($sources[$row->rel_type], $row->rel_id);
            $viewed = $this->date($row->date);
            if ($record === null || $viewed === null) {
                $this->skip('views_tracking', "view #{$row->id} of {$row->rel_type} #{$row->rel_id}: ".($record === null ? "the {$row->rel_type} was not imported" : 'it has no date'));

                continue;
            }
            $this->upsert('views_tracking', (int) $row->id, 'record_views', ['record_type' => $row->rel_type, 'record_id' => $record, 'viewed_at' => $viewed]);
        }
    }

    /** Active time and idle alerts per staff member and day. A day that also has time here keeps the larger number. */
    private function staffActivity(): void
    {
        $days = [];
        if ($this->hasTable('sc_staff_active_time')) {
            foreach ($this->legacy->table($this->prefix.'sc_staff_active_time')->orderBy('tracked_date')->orderBy('staff_id')->get() as $row) {
                $days[$row->staff_id.' '.substr((string) $row->tracked_date, 0, 10)] = ['active_seconds' => max(0, min(86400, (int) $row->seconds)), 'idle_count' => 0, 'last_seen_at' => $this->date($row->last_seen ?? null)];
            }
        }
        if ($this->hasTable('sc_staff_idle_logs')) {
            foreach ($this->legacy->table($this->prefix.'sc_staff_idle_logs')->orderBy('id')->get(['staff_id', 'recorded_at']) as $row) {
                $key = $row->staff_id.' '.substr((string) $row->recorded_at, 0, 10);
                $days[$key] ??= ['active_seconds' => 0, 'idle_count' => 0, 'last_seen_at' => null];
                $days[$key]['idle_count']++;
                $days[$key]['last_seen_at'] = max($days[$key]['last_seen_at'], $this->date($row->recorded_at));
            }
        }
        foreach ($days as $key => $values) {
            [$staff, $day] = explode(' ', $key);
            $this->count('staff active days', 'read');
            $user = $this->target('staff', $staff);
            if ($user === null || ! preg_match('/^2\d{3}-\d{2}-\d{2}$/', $day)) {
                $this->skip('staff active days', "active time of staff #{$staff} on {$day}: the staff member was not imported");

                continue;
            }
            $existing = DB::table('staff_active_days')->where(['user_id' => $user, 'day' => $day])->first();
            if ($existing === null) {
                DB::table('staff_active_days')->insert(['user_id' => $user, 'day' => $day] + $values);
                $this->count('staff active days', 'created');

                continue;
            }
            DB::table('staff_active_days')->where('id', $existing->id)->update([
                'active_seconds' => max((int) $existing->active_seconds, $values['active_seconds']),
                'idle_count' => max((int) $existing->idle_count, $values['idle_count']),
            ]);
            $this->count('staff active days', 'updated');
        }
    }

    private function historySummary(object $row, string $type): string
    {
        $key = trim((string) ($row->description ?? ''));
        if ((int) ($row->custom_activity ?? 0) === 1 || ! preg_match('/^[a-z_]+$/', $key)) {
            return trim(strip_tags($key)) ?: 'Note';
        }
        $args = [];
        $data = (string) ($row->additional_data ?? '');
        $values = $data !== '' ? @unserialize($data, ['allowed_classes' => false]) : [];
        foreach (is_array($values) ? array_values($values) : [] as $value) {
            $value = (string) (is_scalar($value) ? $value : '');
            if (preg_match('#<(original_status|new_status)>(\d+)</#', $value, $status)) {
                $value = self::HISTORY_STATUSES[$type][(int) $status[2]] ?? "status {$status[2]}";
            }
            $args[] = trim(preg_replace(['/\s+/', '/#\s+/'], [' ', '#'], str_replace('|', '', html_entity_decode(strip_tags($value), ENT_QUOTES))) ?? '');
        }
        if (! isset(self::HISTORY_WORDING[$key])) {
            return Str::ucfirst(str_replace('_', ' ', $key)).($args ? ': '.implode(', ', array_filter($args)) : '');
        }
        $sentence = preg_replace_callback('/\{(\d)\}/', fn (array $m): string => $args[(int) $m[1] - 1] ?? '', self::HISTORY_WORDING[$key]) ?? $key;

        return trim(preg_replace(['/\s+/', '/\s+([;,)])/', '/\(\s*payment\s*\)/'], [' ', '$1', ''], $sentence) ?? $sentence);
    }

    /**
     * Tags on records other than leads (leads keep theirs on the lead). A repeat run adds tags that are
     * new in the legacy CRM and never removes one, so tags added here stay.
     */
    private function recordTags(): void
    {
        if (! $this->hasTable('taggables') || ! $this->hasTable('tags')) {
            return;
        }
        $names = $this->legacy->table($this->prefix.'tags')->pluck('name', 'id')->all();
        $unplaced = [];
        // tbltaggables has no id column; it is small, so read it whole in a fixed order.
        $rows = $this->legacy->table($this->prefix.'taggables')->orderBy('rel_type')->orderBy('rel_id')->orderBy('tag_order')->orderBy('tag_id')->get();
        foreach ($rows as $row) {
            $this->count('taggables', 'read');
            $kind = (string) ($row->rel_type ?? '');
            if ($kind === 'lead' || ($kind === 'bookmark' && $this->hasTable('bookmarks'))) {
                $this->count('taggables', 'updated'); // Imported with the lead or link itself.

                continue;
            }
            $tag = trim(Str::limit(preg_replace('/\s+/u', ' ', (string) ($names[$row->tag_id] ?? '')) ?? '', 40, ''));
            if (! isset(self::TAG_RECORDS[$kind])) {
                $unplaced[$kind] = ($unplaced[$kind] ?? 0) + 1;
                $this->count('taggables', 'skipped');

                continue;
            }
            [$type, $source] = self::TAG_RECORDS[$kind];
            $record = $this->target($source, $row->rel_id ?? null);
            if ($record === null || $tag === '') {
                $this->skip('taggables', $tag === '' ? "tag #{$row->tag_id} on {$kind} #{$row->rel_id} has no name"
                    : "tag \"{$tag}\" on {$kind} #{$row->rel_id}: the {$kind} was not imported");

                continue;
            }
            if (DB::table('record_tags')->where(['record_type' => $type, 'record_id' => $record])->whereRaw('lower(tag) = ?', [mb_strtolower($tag)])->exists()) {
                $this->count('taggables', 'updated');

                continue;
            }
            if (DB::table('record_tags')->where(['record_type' => $type, 'record_id' => $record])->count() >= RecordTag::MAX) {
                $this->skip('taggables', "tag \"{$tag}\" on {$kind} #{$row->rel_id}: the record already has ".RecordTag::MAX.' tags');

                continue;
            }
            DB::table('record_tags')->insert(['record_type' => $type, 'record_id' => $record, 'tag' => $tag, 'created_at' => $this->now]);
            $this->count('taggables', 'created');
        }
        foreach ($unplaced as $kind => $count) {
            $this->notImported[] = "{$count} legacy tag(s) on {$kind} records are not imported (no matching record in the new CRM).";
        }
    }

    private function customFieldValues(): void
    {
        if (! $this->hasTable('customfields') || ! $this->hasTable('customfieldsvalues')) {
            return;
        }
        $rows = $this->legacy->table($this->prefix.'customfieldsvalues')->where('fieldto', '!=', 'leads')->orderBy('id')->get()
            ->filter(fn ($row) => trim((string) $row->value) !== '');
        $definitions = $this->legacy->table($this->prefix.'customfields')->where('fieldto', '!=', 'leads')->get()
            ->sortBy([fn ($a, $b) => [(int) ($a->field_order ?? 0), $a->id] <=> [(int) ($b->field_order ?? 0), $b->id]])->keyBy('id');
        $used = $rows->countBy('fieldid');

        $fields = [];
        foreach ($definitions as $id => $definition) {
            $count = (int) ($used[$id] ?? 0);
            if ($count === 0) {
                continue;
            }
            $name = Str::limit(Str::squish((string) $definition->name), 150, '') ?: "Field {$id}";
            [$type] = self::FIELD_RECORDS[$definition->fieldto] ?? [null];
            if ($type === null) {
                $this->notImported[] = "{$count} legacy value(s) of the custom field \"{$name}\" on {$definition->fieldto} are not imported (no matching record in the new CRM).";
            } elseif (preg_match('/\bcard\s*(number|no|#)|\bcv[vc]2?\b|security\s+code/i', $name) === 1) {
                $this->notImported[] = "{$count} legacy value(s) of the custom field \"{$name}\" are not imported: card numbers and security codes must not be stored.";
            } elseif ($type === 'project' && (preg_match(self::SCOPE_FIELD, $name) === 1 || preg_match(self::PERMIT_FIELD, $name) === 1)) {
                continue; // Already on the project itself: scope of work and permit needed.
            } else {
                $fields[$id] = $this->customField((int) $id, $type, $name, $definition);
            }
        }

        foreach ($rows as $row) {
            $field = $fields[$row->fieldid] ?? null;
            if ($field === null) {
                if (! $definitions->has($row->fieldid)) {
                    $this->notImported[] = "custom field value #{$row->id} on {$row->fieldto} #{$row->relid} belongs to a field that was deleted in the legacy CRM.";
                }

                continue;
            }
            $this->count('customfieldsvalues', 'read');
            [$type, $source] = self::FIELD_RECORDS[$row->fieldto] ?? [null, ''];
            $record = $type === $field->record_type ? $this->target($source, $row->relid) : null;
            if ($record === null) {
                $this->skip('customfieldsvalues', "custom field \"{$field->name}\" on {$row->fieldto} #{$row->relid}: that record was not imported or no longer exists in the legacy CRM");

                continue;
            }
            $text = $this->fieldText((string) $row->value);
            if ($field->type === 'multiselect') {
                $text = implode("\n", $this->fieldChoices($text));
            }
            if ($text === '') {
                $this->skip('customfieldsvalues', "custom field \"{$field->name}\" on {$row->fieldto} #{$row->relid} has no readable text");

                continue;
            }
            $value = CustomFieldValue::firstOrNew(['custom_field_id' => $field->id, 'record_id' => $record]);
            $this->count('customfieldsvalues', $value->exists ? 'updated' : 'created');
            if (! $value->exists || $value->value !== $text) {
                $value->fill(['value' => $text, 'updated_by' => null])->save();
            }
        }
    }

    private function customField(int $id, string $type, string $name, object $row): CustomField
    {
        $existing = CustomField::find($this->target('customfields', $id) ?? 0);
        if ($existing !== null) {
            return $existing;
        }
        $kind = self::FIELD_TYPES[$row->type ?? ''] ?? 'text';
        $choices = in_array($kind, CustomField::CHOICES, true) ? $this->fieldChoices((string) ($row->options ?? '')) : [];
        $sensitive = preg_match('/\bbank|card\s*holder|expiration\s*\(|routing|social\s+security|\bssn\b|password/i', $name) === 1;
        $shown = (int) ($row->show_on_client_portal ?? 0) === 1;
        $portal = $shown && ! $sensitive && in_array($type, CustomField::PORTAL_RECORDS, true);
        if ($shown && ! $portal) {
            $this->warnings[] = "custom field \"{$name}\" on {$row->fieldto} was shown to customers in the legacy CRM and is staff-only here.";
        }
        $field = CustomField::create([
            'record_type' => $type, 'name' => $name, 'type' => $kind, 'options' => $choices === [] ? null : $choices,
            'position' => (int) CustomField::where('record_type', $type)->max('position') + 1,
            'customer_visible' => $portal, 'sensitive' => $sensitive, 'hidden' => (int) ($row->active ?? 1) !== 1,
        ]);
        $this->remember('customfields', $id, 'custom_fields', $field->id);

        return $field;
    }

    /** Plain text for a value the legacy CRM may have stored as HTML, with line breaks and link addresses kept. */
    private function fieldText(string $value): string
    {
        if (preg_match('/<[a-z\/]/i', $value) !== 1) {
            return trim(str_replace("\r\n", "\n", html_entity_decode($value, ENT_QUOTES | ENT_HTML5)));
        }

        return SafeHtml::lines(preg_match('/<(p|br|div|li|h[1-6]|table)\b/i', $value) === 1 ? $value : nl2br($value));
    }

    /**
     * Splits a comma-separated list of choices. A comma inside brackets or a number ("$1,000") doesn't separate.
     *
     * @return list<string>
     */
    private function fieldChoices(string $list): array
    {
        $parts = preg_split('/,(?![^()]*\))(?!(?<=\d,)\d{3}(?!\d))/', $list) ?: [];

        return array_values(array_unique(array_filter(array_map(Str::squish(...), $parts), fn (string $part) => $part !== '')));
    }

    // ----- Daily work log -----------------------------------------------------------------

    /** Entries from smart_daily_productivity. Its scores were miscalculated (missing targets), so they stay behind. */
    private function workLog(): void
    {
        if (! $this->hasTable('smart_daily_productivity_entries')) {
            return;
        }
        $categories = ['project task' => 'project_task', 'contract task' => 'contract_task', 'client task' => 'client_task',
            'research task' => 'research', 'client ticket' => 'client_ticket', 'other process' => 'other'];
        foreach ($this->rows('smart_daily_productivity_entries', 'id') as $row) {
            $user = $this->target('staff', $row->staff_id ?? null);
            $day = $this->day($row->entry_date ?? null);
            if ($user === null || $day === null) {
                $this->skip('smart_daily_productivity_entries', "work log entry #{$row->id} has no ".($user === null ? 'imported staff member' : 'date'));

                continue;
            }
            $minutes = (int) ($row->minutes_spent ?? 0);
            $this->upsert('smart_daily_productivity_entries', (int) $row->id, 'work_log_entries', [
                'user_id' => $user,
                'worked_on' => $day,
                'title' => $this->clip($this->plain($row->title ?? null), 255) ?: 'Work log entry',
                'description' => $this->plain($row->description ?? null) ? Str::limit($this->plain($row->description), 5000, '') : null,
                'minutes' => $minutes > 0 ? min($minutes, 1440) : null,
                'category' => $categories[strtolower(trim((string) ($row->category ?? '')))] ?? 'other',
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Phone (call center add-on and lead manager texts) -----------------------------------

    /**
     * The call center add-on (smart_choice_call_center: tblsccc_*) and the lead manager's texts:
     * call results and greeting into the phone settings, staff direct lines, the call log with its
     * recordings, and texts sent from lead pages.
     */
    private function phone(): void
    {
        $this->phoneSettings();
        $this->directLines();
        $this->phoneCalls();
        $this->leadTexts();
    }

    /** Only while nobody has saved the phone settings by hand: an administrator's choices win. */
    private function phoneSettings(): void
    {
        $saved = CrmSetting::query()->where('key', PhoneSettings::KEY)->first();
        if ($saved !== null && $saved->updated_by !== null) {
            $this->warnings[] = 'Phone settings were already saved in the new CRM, so the old call results, greeting and recording choice were left alone.';

            return;
        }
        $settings = PhoneSettings::read();
        $changed = false;
        if ($this->hasTable('sccc_dispositions')) {
            $names = $this->legacy->table($this->prefix.'sccc_dispositions')->where('active', 1)->orderBy('sort_order')->orderBy('id')->pluck('name')
                ->map(fn ($name): string => Str::limit(trim((string) $name), 80, ''))->filter()->unique()->take(40)->values()->all();
            if ($names !== []) {
                $settings['dispositions'] = $names;
                $changed = true;
                $this->count('sccc_dispositions', 'updated');
            }
        }
        $options = $this->hasTable('options') ? $this->legacy->table($this->prefix.'options')->whereIn('name', ['sccc_main_greeting_id', 'sccc_record_calls'])->pluck('value', 'name') : collect();
        if ($this->hasTable('sccc_greetings')) {
            $greetings = $this->legacy->table($this->prefix.'sccc_greetings')->where('active', 1)->orderBy('id')->get();
            $main = $greetings->firstWhere('id', (int) ($options['sccc_main_greeting_id'] ?? 0)) ?? $greetings->firstWhere('type', 'main');
            $spoken = $main ? trim((string) ($main->text_to_speech ?? '')) : '';
            if ($spoken !== '') {
                $settings['greeting'] = Str::limit($spoken, 500, '');
                $changed = true;
                $this->count('sccc_greetings', 'updated');
            } elseif ($main !== null) {
                $this->warnings[] = "The old main greeting \"{$main->name}\" is a recorded audio file. The new phone reads the greeting aloud: type its words under Phone settings.";
            }
        }
        if (isset($options['sccc_record_calls'])) {
            $settings['record_calls'] = (string) $options['sccc_record_calls'] === '1';
            $changed = true;
        }
        if ($changed && ! $this->dryRun) {
            PhoneSettings::write($settings, null);
        }
    }

    /** Staff Twilio numbers, kept in the old CRM as the staff custom field staff_twilio_phone_number. */
    private function directLines(): void
    {
        if (! $this->hasTable('customfields') || ! $this->hasTable('customfieldsvalues') || ! $this->legacy->getSchemaBuilder()->hasColumn($this->prefix.'customfields', 'slug')) {
            return;
        }
        $field = $this->legacy->table($this->prefix.'customfields')->where('fieldto', 'staff')->where('slug', 'staff_twilio_phone_number')->value('id');
        if ($field === null) {
            return;
        }
        $business = Twilio::enabled() ? Twilio::from() : null;
        foreach ($this->legacy->table($this->prefix.'customfieldsvalues')->where('fieldid', $field)->where('fieldto', 'staff')->orderBy('id')->get() as $row) {
            $this->count('staff direct lines', 'read');
            $user = $this->target('staff', $row->relid);
            $number = PhoneNumber::normalize((string) $row->value);
            if ($user === null || $number === null) {
                $this->skip('staff direct lines', "staff #{$row->relid}: ".($user === null ? 'not imported' : 'the number "'.Str::limit((string) $row->value, 30).'" is not a phone number'));

                continue;
            }
            if ($number === $business || DB::table('users')->where('direct_number', $number)->where('id', '!=', $user)->exists()) {
                $this->skip('staff direct lines', "staff #{$row->relid}: {$number} is the business number or already someone else's direct line");

                continue;
            }
            DB::table('users')->where('id', $user)->update(['direct_number' => $number]);
            $this->count('staff direct lines', 'updated');
        }
    }

    private function phoneCalls(): void
    {
        if (! $this->hasTable('sccc_calls')) {
            return;
        }
        $results = $this->hasTable('sccc_dispositions') ? $this->legacy->table($this->prefix.'sccc_dispositions')->pluck('name', 'slug') : collect();
        $recordings = $this->hasTable('sccc_recordings') ? $this->legacy->table($this->prefix.'sccc_recordings')->orderBy('id')->get()->groupBy('call_id') : collect();
        $download = Twilio::enabled() && ! $this->dryRun;
        foreach ($this->rows('sccc_calls', 'id') as $row) {
            $inbound = strtolower((string) ($row->direction ?? '')) === 'inbound';
            $phone = PhoneNumber::normalize((string) ($inbound ? ($row->from_number ?? '') : ($row->to_number ?? '')));
            $subject = $this->callSubject($row, $phone);
            $status = strtolower(trim((string) ($row->status ?? '')));
            $seconds = max(0, (int) ($row->duration ?? 0));
            $outcome = match (true) {
                $status === 'completed' && $seconds > 0 => 'answered',
                $status === 'busy' => 'busy',
                default => 'no_answer',
            };
            $notes = array_filter([
                filled($row->subject ?? null) ? 'Subject: '.trim((string) $row->subject) : null,
                $this->plain($row->notes ?? null),
                $this->aiTranscript($row->ai_summary ?? null),
            ]);
            $recording = $recordings->get($row->id)?->first();
            $recordingSid = $recording && preg_match('/\ARE[0-9a-f]{32}\z/', (string) $recording->twilio_recording_sid) === 1 ? (string) $recording->twilio_recording_sid : null;
            $called = $this->date($row->created_at ?? null) ?? $this->now;
            $sid = preg_match('/\ACA[0-9a-f]{32}\z/', (string) ($row->twilio_sid ?? '')) === 1 ? (string) $row->twilio_sid : null;
            if ($sid !== null && DB::table('call_logs')->where('provider_sid', $sid)->where('id', '!=', $this->target('sccc_calls', $row->id) ?? 0)->exists()) {
                $sid = null; // Already logged here by the new phone (a call during the switch-over).
            }
            $id = $this->upsert('sccc_calls', (int) $row->id, 'call_logs', [
                'subject_type' => $subject[0] ?? null, 'subject_id' => $subject[1] ?? null,
                'user_id' => $this->target('staff', $row->staff_id ?? null),
                'direction' => $inbound ? 'inbound' : 'outbound',
                'outcome' => $outcome,
                'disposition' => filled($row->disposition ?? null) ? Str::limit((string) ($results[$row->disposition] ?? $row->disposition), 80, '') : null,
                'phone' => $phone,
                'duration_minutes' => $seconds > 0 ? min(65535, (int) ceil($seconds / 60)) : null,
                'duration_seconds' => $seconds > 0 ? $seconds : null,
                'notes' => $notes !== [] ? Str::limit(implode("\n\n", $notes), 5000, '') : null,
                'called_at' => $called,
                'provider_sid' => $sid,
                'status' => Str::limit($status, 20, '') ?: null,
                'recording_sid' => $recordingSid,
                'recording_seconds' => $recording && (int) $recording->duration > 0 ? (int) $recording->duration : null,
                'created_at' => $called, 'updated_at' => $this->now,
            ]);
            if ($recordingSid !== null) {
                $this->count('sccc_recordings', 'read');
                $path = "call-recordings/legacy-{$recordingSid}.mp3";
                if (Storage::disk('local')->exists($path)) {
                    DB::table('call_logs')->where('id', $id)->update(['recording_path' => $path]);
                    $this->count('sccc_recordings', 'updated');
                } elseif ($download) {
                    // Copied now, so the audio survives the old Twilio account being closed.
                    try {
                        Storage::disk('local')->put($path, Twilio::recording($recordingSid));
                        DB::table('call_logs')->where('id', $id)->update(['recording_path' => $path]);
                        $this->count('sccc_recordings', 'created');
                    } catch (\Throwable) {
                        $this->skip('sccc_recordings', "recording {$recordingSid} of call #{$row->id} could not be downloaded from Twilio; it still plays from Twilio while the account is open");
                    }
                } else {
                    $this->skip('sccc_recordings', "recording of call #{$row->id} was not copied (Twilio keys are not set here, or this is a dry run); it plays from Twilio once the keys are set");
                }
            }
        }
    }

    /** @return array{0: string, 1: int}|null */
    private function callSubject(object $row, ?string $phone): ?array
    {
        if ($lead = $this->target('leads', $row->lead_id ?? null)) {
            return ['lead', $lead];
        }
        if ($customer = $this->target('clients', $row->client_id ?? null)) {
            return ['customer', $customer];
        }
        $owner = $phone ? PhoneNumber::owner($phone) : null;

        return $owner ? [$owner['type'], $owner['id']] : null;
    }

    /** The turns of an AI agent call (JSON state "sccc_voice_v1"), as plain lines. */
    private function aiTranscript(mixed $raw): ?string
    {
        $state = is_string($raw) ? json_decode($raw, true) : null;
        if (! is_array($state)) {
            return null;
        }
        $turns = $state['history'] ?? $state['turns'] ?? $state['messages'] ?? null;
        if (! is_array($turns)) {
            return null;
        }
        $lines = [];
        foreach ($turns as $turn) {
            if (! is_array($turn)) {
                continue;
            }
            $who = (string) ($turn['role'] ?? $turn['speaker'] ?? '');
            $said = trim((string) ($turn['content'] ?? $turn['text'] ?? ''));
            if ($said !== '' && $who !== 'system') {
                $lines[] = (in_array($who, ['assistant', 'agent', 'ai'], true) ? 'AI agent' : 'Caller').': '.$said;
            }
        }

        return $lines === [] ? null : "AI agent call:\n".implode("\n", $lines);
    }

    /** Texts sent from lead pages through the lead manager add-on (tbllead_manager_conversation). */
    private function leadTexts(): void
    {
        if (! $this->hasTable('lead_manager_conversation')) {
            return;
        }
        foreach ($this->rows('lead_manager_conversation', 'id') as $row) {
            $inbound = str_starts_with(strtolower((string) ($row->sms_direction ?? '')), 'in');
            $phone = PhoneNumber::normalize((string) ($inbound ? ($row->from_number ?? '') : ($row->to_number ?? '')));
            $body = trim((string) ($row->sms_body ?? ''));
            if ($phone === null || $body === '') {
                $this->skip('lead_manager_conversation', "text #{$row->id} has no ".($phone === null ? 'usable phone number' : 'words'));

                continue;
            }
            $lead = ! $inbound && ! (int) ($row->is_client ?? 0) ? $this->target('leads', $row->to_id ?? null) : null;
            $customer = ! $inbound && (int) ($row->is_client ?? 0) ? $this->target('clients', $row->to_id ?? null) : null;
            $owner = $lead || $customer ? null : PhoneNumber::owner($phone);
            $sent = $this->date($row->sms_date ?? null) ?? $this->date($row->added_at ?? null) ?? $this->now;
            $sid = Str::limit(trim((string) ($row->msg_sid ?? '')), 64, '') ?: null;
            if ($sid !== null && DB::table('text_messages')->where('provider_sid', $sid)->where('id', '!=', $this->target('lead_manager_conversation', $row->id) ?? 0)->exists()) {
                $sid = null;
            }
            $this->upsert('lead_manager_conversation', (int) $row->id, 'text_messages', [
                'subject_type' => $lead ? 'lead' : ($customer ? 'customer' : ($owner['type'] ?? null)),
                'subject_id' => $lead ?? $customer ?? ($owner['id'] ?? null),
                'user_id' => $inbound ? null : $this->target('staff', $row->from_id ?? null),
                'direction' => $inbound ? 'inbound' : 'outbound',
                'phone' => $phone,
                'body' => Str::limit($body, 1600, ''),
                'status' => Str::limit(strtolower(trim((string) ($row->sms_status ?? ''))) ?: ($inbound ? 'received' : 'sent'), 20, ''),
                'trigger' => 'manual',
                'provider_sid' => $sid,
                // Old texts don't count as unread.
                'read_at' => $sent,
                'created_at' => $sent, 'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Daily alarms and Telegram --------------------------------------------------------

    /**
     * Task alarms (the daily reminders add-on, tblscdr_tasks). The new alarms repeat on chosen
     * weekdays, so daily and weekly ones come across; every-15-days, every-N-days and monthly ones
     * are listed for the owner to set up by hand. Spoken clips in media/Alarms/ come across as the
     * alarm's own sound when the --media copy has them.
     */
    private function alarms(): void
    {
        if (! $this->hasTable('scdr_tasks')) {
            return;
        }
        $zones = timezone_identifiers_list();
        foreach ($this->rows('scdr_tasks', 'id') as $row) {
            $title = $this->clip($row->title ?? null, 160) ?? 'Alarm';
            $user = $this->target('staff', $row->staff_id ?? null) ?? $this->target('staff', $row->created_by ?? null);
            $time = preg_match('/^([01]?\d|2[0-3]):([0-5]\d)/', trim((string) ($row->time_of_day ?? '')), $parts) === 1
                ? sprintf('%02d:%02d', (int) $parts[1], (int) $parts[2]) : null;
            $days = $this->alarmDays($row);
            if ($user === null || $time === null || $days === null) {
                $reason = $user === null ? 'no imported staff member to ring' : ($time === null ? 'no usable time of day' : 'it repeats '.$this->alarmRepeat($row).', which the new alarms do not do; add it by hand under My alarms');
                $this->skip('scdr_tasks', "alarm #{$row->id} \"{$title}\": {$reason}");

                continue;
            }
            $link = trim((string) ($row->target_url ?? ''));
            if ($link !== '' && $this->oldHost !== null && str_contains(strtolower($link), strtolower($this->oldHost))) {
                $this->warnings[] = "Alarm #{$row->id} \"{$title}\" opened an old CRM page ({$link}). Link it to a task under My alarms if it still matters.";
                $link = '';
            }
            $note = trim(implode("\n", array_filter([$this->plain($row->instructions ?? null), $link !== '' && filter_var($link, FILTER_VALIDATE_URL) ? 'Link: '.$link : null])));
            $alarm = new Alarm([
                'time' => $time, 'days' => $days, 'active' => (int) ($row->active ?? 1) === 1,
                'timezone' => in_array((string) ($row->timezone ?? ''), $zones, true) ? (string) $row->timezone : 'America/New_York',
            ]);
            $alarm->schedule($this->now);
            $values = [
                'user_id' => $user,
                'title' => $title,
                'note' => $note === '' ? null : Str::limit($note, 500, ''),
                'time' => $time,
                'days' => json_encode($days),
                'timezone' => $alarm->timezone,
                'email' => (int) ($row->email_enabled ?? 0) === 1,
                'active' => $alarm->active,
                'next_fire_at' => $alarm->next_fire_at,
                'last_fired_at' => null,
                'dismissed_at' => null,
                'legacy_id' => (int) $row->id,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ];
            $values += $this->alarmAudio($row, $title);
            $this->upsert('scdr_tasks', (int) $row->id, 'alarms', $values);
        }
    }

    /** ISO weekdays (1 = Monday … 7 = Sunday) for a daily or weekly old alarm; null when it repeats some other way. */
    private function alarmDays(object $row): ?array
    {
        $frequency = strtolower(trim((string) ($row->frequency ?? 'daily')));
        // The old CRM counts 0 = Sunday … 6 = Saturday.
        $picked = collect(explode(',', (string) ($row->weekdays ?? '')))->map(fn ($day) => trim($day))
            ->filter(fn ($day) => $day !== '' && ctype_digit($day) && (int) $day <= 6)
            ->map(fn ($day) => (int) $day === 0 ? 7 : (int) $day)->unique()->sort()->values()->all();

        return match ($frequency) {
            'daily', '' => $picked !== [] ? $picked : [1, 2, 3, 4, 5, 6, 7],
            'weekly' => $picked !== [] ? $picked : (is_numeric($row->weekday ?? null) && (int) $row->weekday >= 0 && (int) $row->weekday <= 6 ? [(int) $row->weekday === 0 ? 7 : (int) $row->weekday] : null),
            default => null,
        };
    }

    private function alarmRepeat(object $row): string
    {
        return match (strtolower(trim((string) ($row->frequency ?? '')))) {
            'biweekly' => 'every 15 days',
            'interval' => 'every '.max(1, (int) ($row->interval_days ?? 0)).' days',
            'monthly' => 'monthly',
            default => '"'.Str::limit((string) ($row->frequency ?? ''), 20).'"',
        };
    }

    /**
     * The old alarm's sound clip, copied from the read-only media copy (media/Alarms/<file>).
     *
     * @return array{sound: string, audio_path?: string|null, audio_name?: string|null}
     */
    private function alarmAudio(object $row, string $title): array
    {
        $raw = trim(rawurldecode((string) ($row->audio_file ?? '')));
        if ($raw === '') {
            return ['sound' => 'chime', 'audio_path' => null, 'audio_name' => null];
        }
        $name = basename(str_replace('\\', '/', (string) (parse_url($raw, PHP_URL_PATH) ?: $raw)));
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        $path = "alarm-sounds/legacy-{$row->id}.{$extension}";
        $label = Str::limit($name, 120, '');
        if (! isset(Alarm::AUDIO_TYPES[$extension])) {
            $this->warnings[] = "Alarm #{$row->id} \"{$title}\" used the sound file {$name}, which isn't MP3, WAV, M4A or OGG. It rings with the chime.";

            return ['sound' => 'chime', 'audio_path' => null, 'audio_name' => null];
        }
        if (Storage::disk('local')->exists($path)) {
            return ['sound' => 'custom', 'audio_path' => $path, 'audio_name' => $label];
        }
        $source = $this->media === null ? null : rtrim($this->media, '/').'/Alarms/'.$name;
        if ($source === null || ! is_file($source) || filesize($source) > 3 * 1024 * 1024) {
            $why = $source === null ? 'no --media copy was given' : (is_file($source) ? 'it is over 3 MB' : 'it is not in the media copy');
            $this->warnings[] = "Alarm #{$row->id} \"{$title}\": its sound {$name} was not copied ({$why}). It rings with the chime; upload the clip under My alarms.";

            return ['sound' => 'chime', 'audio_path' => null, 'audio_name' => null];
        }
        if ($this->dryRun) {
            return ['sound' => 'chime', 'audio_path' => null, 'audio_name' => null];
        }
        $stream = fopen($source, 'rb');
        Storage::disk('local')->writeStream($path, $stream);
        if (is_resource($stream)) {
            fclose($stream);
        }
        $this->count('alarm sounds', 'created');

        return ['sound' => 'custom', 'audio_path' => $path, 'audio_name' => $label];
    }

    /**
     * Where Telegram notices went (telegram_chat add-on): one chat, from tbltelegram_info or the
     * default-chat option, and which notices were switched on. Only while nobody has saved the
     * Telegram settings by hand. The bot token is not copied: it goes in the server's .env.
     */
    private function telegramSettings(): void
    {
        if (! $this->hasTable('options')) {
            return;
        }
        $saved = CrmSetting::query()->where('key', TelegramAlerts::KEY)->first();
        if ($saved !== null && $saved->updated_by !== null) {
            $this->warnings[] = 'Telegram alerts were already set up in the new CRM, so the old chat and notice choices were left alone.';

            return;
        }
        $options = $this->legacy->table($this->prefix.'options')->where('name', 'like', 'telegram%')->pluck('value', 'name');
        $chat = null;
        if ($this->hasTable('telegram_info')) {
            $chat = $this->legacy->table($this->prefix.'telegram_info')->whereNotNull('chat_id')->where('chat_id', '!=', '')->orderBy('id')->value('chat_id');
        }
        $chat = trim((string) ($chat ?: ($options['telegram_chat_default_chat_id'] ?? '')));
        $this->count('telegram', 'read');
        if ($chat === '' || ! TelegramAlerts::validChatId($chat)) {
            $this->skip('telegram', $chat === '' ? 'no Telegram chat was set up in the old CRM' : 'the old Telegram chat id is not one Telegram accepts');

            return;
        }
        $on = fn (string $name): bool => (string) ($options[$name] ?? '0') === '1';
        $settings = [
            'chats' => [['id' => $chat, 'name' => 'Old CRM chat']],
            'events' => [
                'lead_created' => $on('telegram_notify_new_leads'),
                'invoice_published' => $on('telegram_notify_invoices_created'),
                'payment_received' => $on('telegram_notify_payments_received'),
                'ticket_created' => $on('telegram_chat_enable_ticket_notice'),
                'booking_requested' => false,
                // The old recruitment form always sent its applications to the Telegram chat.
                'job_application' => true,
            ],
        ];
        if (! $this->dryRun) {
            TelegramAlerts::save($settings, null);
        }
        $this->count('telegram', $saved === null ? 'created' : 'updated');
        if (! TelegramAlerts::configured()) {
            $this->warnings[] = 'Telegram alerts are set to the old chat, but they stay off until TELEGRAM_BOT_TOKEN (the old bot token) is in the server .env.';
        }
    }

    // ----- Solar --------------------------------------------------------------------------

    /**
     * The Solar Pro add-on: settings (while nobody has saved them here), equipment, utilities,
     * analyses with their monthly figures, proposals and comments, contract templates, and solar
     * contracts as ordinary contracts. Google keys are not copied (they were stored encrypted):
     * they go in the server .env as GOOGLE_SOLAR_API_KEY.
     */
    private function solar(): void
    {
        if (! $this->hasTable('solar_analyses')) {
            return;
        }
        $this->solarSettings();
        foreach ($this->hasTable('solar_equipment') ? $this->rows('solar_equipment', 'id') : [] as $row) {
            $kind = strtolower(trim((string) ($row->type ?? '')));
            $this->upsert('solar_equipment', (int) $row->id, 'solar_equipment', [
                'kind' => in_array($kind, ['panel', 'inverter', 'battery'], true) ? $kind : 'other',
                'manufacturer' => $this->clip($row->manufacturer ?? null, 120) ?? 'Unknown',
                'model' => $this->clip($row->model ?? null, 191) ?? 'Unknown',
                'watts' => is_numeric($row->watts ?? null) && (float) $row->watts > 0 ? (float) $row->watts : null,
                'warranty_years' => is_numeric($row->warranty_years ?? null) ? min(60, max(0, (int) $row->warranty_years)) : null,
                'cost_cents' => (int) ($this->cents($row->cost ?? null) ?? 0) > 0 ? $this->cents($row->cost) : null,
                'sale_price_cents' => (int) ($this->cents($row->sale_price ?? null) ?? 0) > 0 ? $this->cents($row->sale_price) : null,
                'active' => (int) ($row->active ?? 1) === 1,
                'legacy_id' => (int) $row->id,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
        foreach ($this->hasTable('solar_utilities') ? $this->rows('solar_utilities', 'id') : [] as $row) {
            $website = trim((string) ($row->website ?? ''));
            $this->upsert('solar_utilities', (int) $row->id, 'solar_utilities', [
                'name' => $this->clip($row->name ?? null, 191) ?? "Utility {$row->id}",
                'short_name' => $this->clip($row->short_name ?? null, 80),
                'service_area' => $this->clip($row->service_area ?? null, 191),
                'website' => filter_var($website, FILTER_VALIDATE_URL) ? Str::limit($website, 191, '') : null,
                'active' => (int) ($row->active ?? 1) === 1,
                'legacy_id' => (int) $row->id,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
        $this->solarAnalyses();
        $this->solarProposals();
        $this->solarTemplates();
        $this->solarContracts();
    }

    private function solarSettings(): void
    {
        if (! $this->hasTable('options')) {
            return;
        }
        if (! SolarSettings::untouched()) {
            $this->warnings[] = 'Solar settings were already saved in the new CRM, so the old Solar Pro settings were left alone.';

            return;
        }
        $options = $this->legacy->table($this->prefix.'options')->where('name', 'like', 'solar_pro_%')->pluck('value', 'name');
        if ($options->isEmpty()) {
            return;
        }
        $names = ['default_panel_watts' => 'default_panel_watts', 'daily_kwh_400' => 'daily_kwh_small', 'daily_kwh_440' => 'daily_kwh_large',
            'target_offset_pct' => 'target_offset_pct', 'system_loss_pct' => 'system_loss_pct', 'shading_loss_pct' => 'shading_loss_pct',
            'production_multiplier_pct' => 'production_multiplier_pct', 'price_per_panel' => 'price_per_panel', 'price_per_watt' => 'price_per_watt',
            'default_customer_charge' => 'customer_charge', 'default_energy_rate' => 'energy_rate', 'utility_escalation_pct' => 'utility_escalation_pct',
            'solar_degradation_pct' => 'degradation_pct', 'financial_years' => 'financial_years', 'finance_apr_pct' => 'finance_apr_pct',
            'finance_term_years' => 'finance_term_years', 'finance_down_payment' => 'finance_down_payment', 'co2_kg_per_kwh' => 'co2_kg_per_kwh',
            'tree_kg_co2_year' => 'tree_kg_co2_year', 'car_co2_tons_year' => 'car_co2_tons_year'];
        $settings = SolarSettings::read();
        foreach ($names as $old => $new) {
            if (is_numeric($options['solar_pro_'.$old] ?? null)) {
                $settings[$new] = (float) $options['solar_pro_'.$old];
            }
        }
        if (in_array($options['solar_pro_pricing_mode'] ?? null, ['panel', 'watt'], true)) {
            $settings['pricing_mode'] = $options['solar_pro_pricing_mode'];
        }
        $quality = strtoupper((string) ($options['solar_pro_google_required_quality'] ?? ''));
        if (in_array($quality, ['HIGH', 'MEDIUM', 'BASE'], true)) {
            $settings['required_quality'] = $quality;
        }
        $state = strtoupper(trim((string) ($options['solar_pro_default_state'] ?? '')));
        if (preg_match('/^[A-Z]{2}$/', $state)) {
            $settings['default_state'] = $state;
        }
        foreach (['public_calculator_enabled' => 'public_enabled', 'public_create_lead' => 'public_create_lead'] as $old => $new) {
            if (isset($options['solar_pro_'.$old])) {
                $settings[$new] = (string) $options['solar_pro_'.$old] === '1';
            }
        }
        if ($settings['pricing_mode'] === 'watt' && (float) $settings['price_per_watt'] <= 0) {
            $settings['pricing_mode'] = 'panel';
        }
        if (! $this->dryRun) {
            SolarSettings::write($settings, null);
        }
        $this->count('solar settings', 'updated');
        if ((string) ($options['solar_pro_google_api_key'] ?? '') !== '') {
            $this->warnings[] = 'The old Solar module had a Google key. Put a Google key with the Solar and Geocoding APIs in the server .env (GOOGLE_SOLAR_API_KEY); until then solar analyses use the quick estimate.';
        }
        if ($settings['public_enabled']) {
            $this->warnings[] = 'The public solar calculator was on in the old CRM, so it is on here too (/forms/solar). Turn it off under Solar settings if you don\'t want it yet.';
        }
    }

    private function solarAnalyses(): void
    {
        $settings = SolarSettings::read();
        $months = $this->hasTable('solar_production_monthly') ? $this->legacy->table($this->prefix.'solar_production_monthly')->orderBy('month_number')->get()->groupBy('analysis_id') : collect();
        foreach ($this->rows('solar_analyses', 'id') as $row) {
            $consumption = (float) ($row->annual_consumption_kwh ?? 0);
            $panels = (int) ($row->panel_count ?? 0);
            if ($consumption <= 0 || $panels < 1 || trim((string) ($row->address ?? '')) === '') {
                $this->skip('solar_analyses', "analysis #{$row->id} has no ".($consumption <= 0 ? 'yearly use' : ($panels < 1 ? 'system size' : 'address')));

                continue;
            }
            $assumptions = json_decode((string) ($row->assumptions_json ?? ''), true);
            $billCents = (int) ($this->cents($row->average_monthly_bill ?? null) ?? 0) ?: null;
            $priceCents = (int) ($this->cents($row->system_price ?? 0) ?? 0);
            $production = (float) ($row->annual_production_kwh ?? 0);
            $monthly = [];
            $withTotal = 0;
            foreach ($months->get($row->id, collect()) as $month) {
                $with = (int) ($this->cents($month->utility_cost_with_solar ?? 0) ?? 0);
                $withTotal += $with;
                $monthly[] = ['month' => (int) $month->month_number, 'production_kwh' => (float) $month->production_kwh, 'consumption_kwh' => (float) $month->consumption_kwh,
                    'bill_without_cents' => (int) ($this->cents($month->utility_cost_without_solar ?? 0) ?? 0), 'bill_with_cents' => $with,
                    'savings_cents' => (int) ($this->cents($month->savings ?? 0) ?? 0)];
            }
            if (count($monthly) !== 12) {
                $redo = SolarCalculator::run($settings, ['consumption_kwh' => $consumption, 'panel_watts' => (float) $row->panel_watts], null);
                $scale = $redo['annual_production_kwh'] > 0 ? $production / $redo['annual_production_kwh'] : 1;
                $monthly = array_map(fn (array $month) => ['production_kwh' => round($month['production_kwh'] * $scale, 2)] + $month, $redo['monthly']);
                $withTotal = array_sum(array_column($monthly, 'bill_with_cents'));
            }
            $year1 = (int) ($this->cents($row->year1_savings ?? 0, true) ?? 0);
            $token = preg_match('/^[a-f0-9]{48}$/', (string) ($row->public_token ?? '')) === 1 ? (string) $row->public_token : null;
            $existing = $this->target('solar_analyses', $row->id);
            $created = $this->date($row->created_at ?? null) ?? $this->now;
            $this->upsert('solar_analyses', (int) $row->id, 'solar_analyses', [
                ...($existing === null ? ['public_token' => $token ?? bin2hex(random_bytes(24))] : []),
                'status' => in_array($row->status ?? null, ['draft', 'lead_created'], true) ? $row->status : 'draft',
                'method' => ($row->analysis_method ?? '') === 'quick_estimate' ? 'quick_estimate' : 'google_solar',
                'source' => ($row->analysis_source ?? '') === 'google_solar' ? 'google_solar' : 'estimate',
                'first_name' => $this->clip($row->first_name ?? null, 100) ?? 'Customer',
                'last_name' => $this->clip($row->last_name ?? null, 100),
                'email' => $this->email($row->email ?? null),
                'phone' => $this->clip($row->phone ?? null, 50),
                'address' => $this->clip($row->address ?? null, 255),
                'city' => $this->clip($row->city ?? null, 100),
                'state' => $this->clip($row->state ?? null, 60),
                'zip' => $this->clip($row->zip ?? null, 20),
                'latitude' => is_numeric($row->latitude ?? null) ? (float) $row->latitude : null,
                'longitude' => is_numeric($row->longitude ?? null) ? (float) $row->longitude : null,
                'imagery_quality' => $this->clip($row->imagery_quality ?? null, 20),
                'utility_id' => $this->target('solar_utilities', $row->utility_id ?? null),
                'panel_equipment_id' => $this->target('solar_equipment', $row->panel_equipment_id ?? null),
                'inverter_equipment_id' => $this->target('solar_equipment', $row->inverter_equipment_id ?? null),
                'annual_consumption_kwh' => $consumption,
                'average_monthly_bill_cents' => $billCents,
                'panel_watts' => (float) ($row->panel_watts ?? 0) ?: (float) $settings['default_panel_watts'],
                'panel_count' => $panels,
                'system_kw' => (float) ($row->system_kw ?? 0),
                'annual_production_kwh' => $production,
                'offset_pct' => (float) ($row->solar_offset_pct ?? 0),
                'price_cents' => $priceCents,
                'year1_savings_cents' => $year1,
                'payback_years' => is_numeric($row->payback_years ?? null) && (float) $row->payback_years > 0 ? (float) $row->payback_years : null,
                'lifetime_savings_cents' => (int) ($this->cents($row->lifetime_savings ?? 0, true) ?? 0),
                'monthly' => json_encode($monthly),
                ...array_map('json_encode', SolarCalculator::summaries($settings, $priceCents, $production, $year1, $withTotal, $billCents)),
                'assumptions' => json_encode(is_array($assumptions) ? $assumptions : []),
                'lead_id' => $this->target('leads', $row->lead_id ?? null),
                'customer_account_id' => $this->target('clients', $row->client_id ?? null),
                'created_by' => $this->target('staff', $row->created_by ?? null),
                'legacy_id' => (int) $row->id,
                'created_at' => $created, 'updated_at' => $this->now,
            ]);
        }
    }

    private function solarProposals(): void
    {
        foreach ($this->hasTable('solar_proposals') ? $this->rows('solar_proposals', 'id') : [] as $row) {
            $analysis = $this->target('solar_analyses', $row->analysis_id ?? null);
            if ($analysis === null) {
                $this->skip('solar_proposals', "proposal #{$row->id} has no imported analysis");

                continue;
            }
            $token = preg_match('/^[a-f0-9]{48}$/', (string) ($row->public_token ?? '')) === 1 ? (string) $row->public_token : null;
            $this->upsert('solar_proposals', (int) $row->id, 'solar_proposals', [
                ...($this->target('solar_proposals', $row->id) === null ? ['public_token' => $token ?? bin2hex(random_bytes(24))] : []),
                'solar_analysis_id' => $analysis,
                'title' => $this->clip($row->title ?? null, 191) ?? 'Solar Proposal',
                'status' => in_array($row->status ?? null, ['draft', 'sent', 'accepted', 'declined'], true) ? $row->status : 'draft',
                'expires_on' => $this->day($row->expires_on ?? null),
                'sent_at' => $this->date($row->sent_at ?? null),
                'accepted_name' => $this->clip($row->accepted_name ?? null, 191),
                'accepted_email' => $this->email($row->accepted_email ?? null),
                'accepted_phone' => $this->clip($row->accepted_phone ?? null, 60),
                'accepted_ip' => $this->clip($row->accepted_ip ?? null, 64),
                'accepted_user_agent' => $this->clip($row->accepted_user_agent ?? null, 255),
                'accepted_at' => $this->date($row->accepted_at ?? null),
                'declined_at' => $this->date($row->declined_at ?? null),
                'created_by' => $this->target('staff', $row->created_by ?? null),
                'legacy_id' => (int) $row->id,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
        foreach ($this->hasTable('solar_proposal_comments') ? $this->rows('solar_proposal_comments', 'id') : [] as $row) {
            $proposal = $this->target('solar_proposals', $row->proposal_id ?? null);
            $body = $this->plain($row->message ?? null);
            if ($proposal === null || $body === null || $body === '') {
                $this->skip('solar_proposal_comments', "comment #{$row->id} has no ".($proposal === null ? 'imported proposal' : 'words'));

                continue;
            }
            $staff = $this->target('staff', $row->staff_id ?? null);
            $when = $this->date($row->created_at ?? null) ?? $this->now;
            $this->upsert('solar_proposal_comments', (int) $row->id, 'solar_proposal_comments', [
                'solar_proposal_id' => $proposal,
                'user_id' => $staff,
                'author_name' => $staff ? (string) DB::table('users')->where('id', $staff)->value('name') : ($this->clip($row->contact_name ?? null, 191) ?? 'Customer'),
                'author_email' => $staff ? null : $this->email($row->contact_email ?? null),
                'body' => Str::limit($body, 3000, ''),
                'legacy_id' => (int) $row->id,
                'created_at' => $when, 'updated_at' => $when,
            ]);
        }
    }

    /** Solar contract templates become contract templates ("Solar: Financing"), unless edited here since. */
    private function solarTemplates(): void
    {
        foreach ($this->hasTable('solar_contract_templates') ? $this->rows('solar_contract_templates', 'id') : [] as $row) {
            $existing = $this->target('solar_contract_templates', $row->id);
            if ($existing !== null && DB::table('agreement_templates')->where('id', $existing)->whereNotNull('updated_by')->exists()) {
                $this->skip('solar_contract_templates', "template #{$row->id} was changed in the new CRM");

                continue;
            }
            $html = (string) preg_replace('/\{solar_initial:[a-z0-9_]{1,60}\}/', '{customer_initials}', (string) ($row->content ?? ''));
            $formatted = str_contains($html, '<') ? $this->documentHtml($html, "solar contract template #{$row->id}") : null;
            if ($formatted === null) {
                $this->skip('solar_contract_templates', "template #{$row->id} has no contract text");

                continue;
            }
            $this->upsert('solar_contract_templates', (int) $row->id, 'agreement_templates', [
                'kind' => 'contract',
                'name' => Str::limit('Solar: '.trim((string) ($row->name ?? 'Contract')), 180, ''),
                ...$formatted,
                'created_by' => $this->target('staff', $row->created_by ?? null),
                'updated_by' => null,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
    }

    /**
     * Solar contracts become contracts under Sales, linked to their analysis. A signed one keeps its
     * drawn signature, and its initials images go into the text where the boxes were.
     */
    private function solarContracts(): void
    {
        $initials = $this->hasTable('solar_contract_initials') ? $this->legacy->table($this->prefix.'solar_contract_initials')->get()->groupBy('contract_id') : collect();
        foreach ($this->hasTable('solar_contracts') ? $this->rows('solar_contracts', 'id') : [] as $row) {
            if ((int) ($row->native_contract_id ?? 0) > 0 && $this->target('contracts', $row->native_contract_id) !== null) {
                $this->skip('solar_contracts', "solar contract #{$row->id} is the same as contract #{$row->native_contract_id}, imported with the other contracts");

                continue;
            }
            $analysisId = $this->target('solar_analyses', $row->analysis_id ?? null);
            $analysis = $analysisId ? DB::table('solar_analyses')->where('id', $analysisId)->first(['lead_id', 'customer_account_id']) : null;
            if ($analysis === null || ($analysis->lead_id === null && $analysis->customer_account_id === null)) {
                $this->skip('solar_contracts', "solar contract #{$row->id} has no imported analysis with a lead or customer");

                continue;
            }
            $signature = preg_match('#^data:image/png;base64,[A-Za-z0-9+/=]+$#', (string) ($row->signature_data ?? '')) === 1 && strlen((string) $row->signature_data) < 300000 ? (string) $row->signature_data : null;
            $signed = ($row->status ?? '') === 'signed' || $signature !== null && $this->date($row->signed_at ?? null) !== null;
            $boxes = [];
            foreach ($initials->get($row->id, collect()) as $box) {
                if (preg_match('#^data:image/png;base64,[A-Za-z0-9+/=]+$#', (string) $box->initials_data) === 1) {
                    $boxes[(string) $box->field_key] = '<img src="'.$box->initials_data.'" alt="Initials" style="height:32px">';
                }
            }
            $html = (string) preg_replace_callback('/\{solar_initial:([a-z0-9_]{1,60})\}/', fn (array $match): string => $signed ? ($boxes[$match[1]] ?? '') : '{customer_initials}', (string) ($row->content ?? ''));
            $formatted = $this->documentHtml($html, "solar contract #{$row->id}");
            if ($formatted === null) {
                $this->skip('solar_contracts', "solar contract #{$row->id} has no contract text");

                continue;
            }
            $created = $this->date($row->created_at ?? null) ?? $this->now;
            $existing = $this->target('solar_contracts', $row->id);
            $this->upsert('solar_contracts', (int) $row->id, 'agreements', [
                ...($existing === null ? ['public_hash' => Str::random(32)] : []),
                'kind' => 'contract',
                'customer_account_id' => $analysis->customer_account_id,
                'lead_id' => $analysis->customer_account_id ? null : $analysis->lead_id,
                'solar_analysis_id' => $analysisId,
                'created_by' => $this->staffId($row->created_by ?? null),
                'title' => $this->clip($row->title ?? null, 180) ?? "Solar contract {$row->id}",
                ...$formatted,
                'value_cents' => $this->cents($row->contract_value ?? 0) ?? 0,
                'starts_on' => $this->day($row->start_date ?? null),
                'ends_on' => $this->day($row->end_date ?? null),
                'status' => $signed ? 'accepted' : (($row->status ?? '') === 'sent' ? 'sent' : 'draft'),
                'sent_at' => $signed || ($row->status ?? '') === 'sent' ? $created : null,
                'accepted_at' => $signed ? ($this->date($row->signed_at ?? null) ?? $created) : null,
                'signer_name' => $signed ? $this->clip($row->signed_name ?? null, 120) : null,
                'signer_email' => $signed ? $this->email($row->signed_email ?? null) : null,
                'signer_ip' => $signed ? $this->clip($row->signature_ip ?? null, 45) : null,
                'signature' => $signed ? $signature : null,
                'revision' => 1,
                'created_at' => $created,
                'updated_at' => $this->now,
            ]);
        }
    }

    // ----- Time off -----------------------------------------------------------------------

    /** Time off requests (smartchoice_time_off: tblscto_requests, recipients and comments). */
    private function timeOff(): void
    {
        if (! $this->hasTable('scto_requests')) {
            return;
        }
        $statuses = ['approved' => 'approved', 'pending' => 'pending', 'rejected' => 'declined', 'declined' => 'declined', 'denied' => 'declined', 'cancelled' => 'cancelled', 'canceled' => 'cancelled'];
        foreach ($this->rows('scto_requests', 'id') as $row) {
            $user = $this->target('staff', $row->staff_id ?? null);
            $starts = $this->date($row->starts_at ?? null);
            $ends = $this->date($row->ends_at ?? null);
            if ($user === null || $starts === null || $ends === null || $ends->lessThanOrEqualTo($starts)) {
                $this->skip('scto_requests', "time off request #{$row->id} has no ".($user === null ? 'imported staff member' : 'usable dates'));

                continue;
            }
            $type = strtolower(trim((string) ($row->leave_type ?? '')));
            $reason = $this->plain($row->reason ?? null) ?: null;
            if (! array_key_exists($type, TimeOffRequest::TYPES)) {
                $reason = trim('Type in the old CRM: '.($type ?: 'none')."\n\n".($reason ?? '')) ?: null;
                $type = 'other';
            }
            // The one comment table has no home of its own; comments are kept under the reason.
            foreach ($this->hasTable('scto_comments') ? $this->legacy->table($this->prefix.'scto_comments')->where('request_id', $row->id)->orderBy('id')->get() : [] as $comment) {
                $by = DB::table('users')->where('id', $this->target('staff', $comment->staff_id ?? null))->value('name') ?? 'a former staff member';
                $reason = trim(($reason ?? '')."\n\nComment from {$by}: ".$this->plain($comment->body ?? ''));
            }
            $status = $statuses[strtolower(trim((string) ($row->status ?? 'pending')))] ?? 'pending';
            $id = $this->upsert('scto_requests', (int) $row->id, 'time_off_requests', [
                'user_id' => $user,
                'leave_type' => $type,
                'subject' => $this->clip($this->plain($row->subject ?? null), 190) ?: TimeOffRequest::TYPES[$type],
                'starts_at' => $starts, 'ends_at' => $ends,
                'reason' => $reason === null ? null : Str::limit($reason, 5000, ''),
                'status' => $status,
                'reviewed_by' => in_array($status, ['approved', 'declined'], true) ? $this->target('staff', $row->reviewed_by ?? null) : null,
                'reviewed_at' => in_array($status, ['approved', 'declined'], true) ? $this->date($row->reviewed_at ?? null) : null,
                'review_note' => $this->plain($row->review_note ?? null) ?: null,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
            foreach ($this->hasTable('scto_recipients') ? $this->legacy->table($this->prefix.'scto_recipients')->where('request_id', $row->id)->get() : [] as $recipient) {
                $person = $this->target('staff', $recipient->staff_id ?? null);
                if ($person !== null && $person !== $user) {
                    DB::table('time_off_recipients')->insertOrIgnore(['time_off_request_id' => $id, 'user_id' => $person]);
                }
            }
        }
        if ($this->hasTable('scto_attachments') && ($count = $this->legacy->table($this->prefix.'scto_attachments')->count()) > 0) {
            $this->notImported[] = "{$count} legacy time off attachments are not imported (time off requests have no files in the new CRM).";
        }
    }

    // ----- Team chat ----------------------------------------------------------------------

    /**
     * Staff chat (prchat): one room per pair of people, plus the groups. Messages are only ever
     * added, never rewritten, so edits made here survive a second run. Files are links to
     * modules/prchat/uploads, copied to {uploads}/prchat before the import.
     */
    private function chat(): void
    {
        if (! $this->hasTable('chatmessages') || ! $this->hasTable('chatgroups')) {
            return;
        }
        $members = [];
        if ($this->hasTable('chatgroupmembers')) {
            foreach ($this->rows('chatgroupmembers', 'id') as $row) {
                $members[(int) $row->group_id][] = $this->target('staff', $row->member_id ?? null);
            }
        }
        foreach ($this->rows('chatgroups', 'id') as $row) {
            $creator = $this->target('staff', $row->created_by_id ?? null);
            // Group names were stored as channel names: "presence-Marketing-Team".
            $name = Str::squish(str_replace('-', ' ', preg_replace('/^presence-/', '', (string) $this->plain($row->group_name ?? null)) ?? ''));
            if ($this->target('chatgroups', $row->id) !== null) {
                continue; // Renames and member changes made here win.
            }
            $room = $this->upsert('chatgroups', (int) $row->id, 'chat_rooms', [
                'name' => $this->clip($name, 120) ?: 'Group '.$row->id, 'created_by' => $creator,
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
            $this->chatMembers($room, $members[(int) $row->id] ?? []);
        }

        $read = [];
        foreach ($this->rows('chatmessages', 'id') as $row) {
            $from = $this->target('staff', $row->sender_id ?? null);
            $to = $this->target('staff', $row->reciever_id ?? null);
            if ($from === null || $to === null || $from === $to) {
                $this->skip('chatmessages', "chat message #{$row->id} has no imported sender or recipient");

                continue;
            }
            $room = DB::table('chat_rooms')->where('direct_key', ChatRoom::directKey($from, $to))->value('id');
            if ($room === null) {
                $room = DB::table('chat_rooms')->insertGetId(['direct_key' => ChatRoom::directKey($from, $to), 'created_by' => $from,
                    'created_at' => $this->date($row->time_sent ?? null) ?? $this->now, 'updated_at' => $this->now]);
                $this->count('chat_rooms', 'created');
            }
            $this->chatMembers((int) $room, [$from, $to]);
            $id = $this->chatMessage('chatmessages', $row, (int) $room, $from);
            $read[$room][$from] = $id;
            if ((int) ($row->viewed ?? 1) === 1) {
                $read[$room][$to] = $id;
            }
        }
        foreach ($this->hasTable('chatgroupmessages') ? $this->rows('chatgroupmessages', 'id') : [] as $row) {
            $room = $this->target('chatgroups', $row->group_id ?? null);
            if ($room === null) {
                $this->skip('chatgroupmessages', "group chat message #{$row->id} has no imported group");

                continue;
            }
            $id = $this->chatMessage('chatgroupmessages', $row, $room, $this->target('staff', $row->sender_id ?? null));
            // The legacy CRM kept no read marks for groups, so their history starts as read.
            foreach (DB::table('chat_members')->where('chat_room_id', $room)->pluck('user_id') as $member) {
                $read[$room][$member] = $id;
            }
        }
        foreach ($read as $room => $people) {
            foreach ($people as $user => $id) {
                DB::table('chat_members')->where('chat_room_id', $room)->where('user_id', $user)->where('last_read_id', '<', $id)->update(['last_read_id' => $id]);
            }
            DB::table('chat_rooms')->where('id', $room)->update(['last_message_at' => DB::table('chat_messages')->where('chat_room_id', $room)->max('created_at')]);
        }
    }

    /** @param list<int|null> $users */
    private function chatMembers(int $room, array $users): void
    {
        DB::table('chat_members')->insertOrIgnore(array_map(fn (int $user): array => ['chat_room_id' => $room, 'user_id' => $user,
            'created_at' => $this->now, 'updated_at' => $this->now], array_values(array_unique(array_filter($users)))));
    }

    private function chatMessage(string $source, object $row, int $room, ?int $author): int
    {
        if (($existing = $this->target($source, $row->id)) !== null) {
            $this->count($source, 'updated');

            return $existing;
        }
        $body = trim(html_entity_decode((string) ($row->message ?? ''), ENT_QUOTES | ENT_HTML5));
        $file = [];
        // An attachment is a message that is nothing but its file's address.
        if (preg_match('~^https?://\S+?/modules/prchat/uploads/([^\r\n]+)$~u', $body, $match)) {
            $path = str_replace('..', '', rawurldecode($match[1]));
            $from = $this->uploads === null ? null : rtrim($this->uploads, '/').'/prchat/'.$path;
            $name = Str::limit(basename($path), 180, '');
            if ($from !== null && is_file($from) && is_readable($from)) {
                $blob = (string) Str::uuid();
                if (! $this->dryRun) {
                    $stream = fopen($from, 'rb');
                    Storage::disk('local')->writeStream('chat-files/'.$blob, $stream);
                    is_resource($stream) && fclose($stream);
                }
                $file = ['file_name' => $name, 'blob_id' => $blob, 'file_size' => (int) min(filesize($from), 4294967295)];
                $body = '';
            } else {
                $this->warnings[] = "{$source} #{$row->id}: prchat/{$path} was not found in the uploads copy; the message keeps the file's name.";
                $body = "File from the old chat, not imported: {$name}";
            }
        }
        $reactions = [];
        foreach (json_decode((string) ($row->reactions ?? ''), true) ?: [] as $emoji => $people) {
            $users = array_values(array_filter(array_map(fn ($id) => $this->target('staff', $id), (array) $people)));
            if ($users !== []) {
                $reactions[$emoji] = $users;
            }
        }
        $at = $this->date($row->time_sent ?? null) ?? $this->now;

        return $this->upsert($source, (int) $row->id, 'chat_messages', $file + [
            'chat_room_id' => $room, 'user_id' => $author, 'body' => $body === '' ? null : $body,
            'file_name' => null, 'blob_id' => null, 'file_size' => null,
            'reactions' => $reactions === [] ? null : json_encode($reactions, JSON_UNESCAPED_UNICODE),
            'edited_at' => $this->date($row->edited_at ?? null), 'created_at' => $at, 'updated_at' => $at,
        ]);
    }

    // ----- Project files, task history, visits, reminders and the project timeline ---------------

    /** A project's Files tab: pictures go to the site photo gallery, everything else to its files. */
    private function projectFiles(): void
    {
        foreach ($this->hasTable('project_files') ? $this->rows('project_files', 'id') : [] as $row) {
            $project = $this->target('projects', $row->project_id ?? null);
            if ($project === null) {
                $this->skip('project_files', "project file #{$row->id} has no imported project");

                continue;
            }
            if (filled($row->external ?? null)) {
                $this->skip('project_files', "project file #{$row->id} is a {$row->external} link, not a stored file");

                continue;
            }
            $stored = basename((string) ($row->file_name ?? ''));
            $source = $this->uploads === null ? null : rtrim($this->uploads, '/').'/projects/'.(int) $row->project_id.'/'.$stored;
            if ($source === null || $stored === '' || ! is_file($source) || ! is_readable($source)) {
                $this->skip('project_files', "project file #{$row->id}: projects/{$row->project_id}/{$stored} was not found in the uploads copy");

                continue;
            }
            $name = Str::limit(preg_replace('/[\p{Cc}\/\\\\]+/u', '-', (string) (($row->original_file_name ?? '') ?: $stored)) ?? 'Document', 180, '');
            $contact = $this->target('contacts', $row->contact_id ?? null);
            $shared = $contact !== null || (int) ($row->visible_to_customer ?? 0) === 1;
            $mime = @getimagesize($source)['mime'] ?? null;
            $photo = in_array($mime, ProjectPhoto::TYPES, true);
            [$table, $folder] = $photo ? ['project_photos', 'project-photos/'] : ['customer_files', 'customer-files/'];

            $existing = $this->target('project_files', $row->id);
            $blob = ($existing ? DB::table($table)->where('id', $existing)->value('blob_id') : null) ?? (string) Str::uuid();
            if (! $this->dryRun && ! Storage::disk('local')->exists($folder.$blob)) {
                $stream = fopen($source, 'rb');
                Storage::disk('local')->writeStream($folder.$blob, $stream);
                is_resource($stream) && fclose($stream);
            }
            $this->upsert('project_files', (int) $row->id, $table, [
                'project_id' => $project,
                'uploaded_by' => $contact ?? $this->staffId($row->staffid ?? null),
                'blob_id' => $blob,
                'size' => (int) min(filesize($source), 4294967295),
                'customer_visible' => $shared,
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
                'updated_at' => $this->now,
            ] + ($photo
                ? ['task_id' => null, 'mime' => $mime, 'caption' => $this->photoCaption($row, $name)]
                : ['customer_account_id' => $this->projectAccount($project), 'name' => $name, 'customer_upload' => $contact !== null]));
        }
    }

    /** What staff wrote about a picture, or its file name when that isn't just what the camera called it. */
    private function photoCaption(object $row, string $name): ?string
    {
        $written = $this->clip($this->plain($row->description ?? null), 200);
        if ($written !== null) {
            return $written;
        }
        foreach ([(string) ($row->subject ?? ''), $name] as $title) {
            $title = trim(preg_replace('/\.[a-z0-9]{3,4}$/i', '', $title) ?? '');
            if ($title !== '' && ! preg_match('/^(img|dsc|pxl|image|photo|signal|whatsapp|screenshot|fb_img|received)\b|^(img|dsc|pxl)_|^[\d\s._()-]+$|^[0-9a-f-]{16,}/i', $title)) {
                return $this->clip($title, 200);
            }
        }

        return null;
    }

    /** Task comments, checklists and time. */
    private function work(): void
    {
        foreach ($this->hasTable('task_comments') ? $this->rows('task_comments', 'id') : [] as $row) {
            $task = $this->target('tasks', $row->taskid ?? null);
            if ($task === null) {
                $this->skip('task_comments', "task comment #{$row->id} has no imported task");

                continue;
            }
            $author = $this->target('contacts', $row->contact_id ?? null) ?? $this->target('staff', $row->staffid ?? null);
            $body = trim(str_replace('[task_attachment]', '', (string) $this->plain($row->content ?? null)));
            $files = $this->hasTable('files') ? $this->legacy->table($this->prefix.'files')->where('rel_type', 'task')
                ->where(fn ($query) => $query->where('task_comment_id', $row->id)->when((int) ($row->file_id ?? 0) > 0, fn ($query) => $query->orWhere('id', $row->file_id)))
                ->orderBy('id')->pluck('file_name')->all() : [];
            $body = trim($body.($files === [] ? '' : "\n\nAttached: ".implode(', ', $files)));
            if ($body === '') {
                $this->skip('task_comments', "task comment #{$row->id} is empty");

                continue;
            }
            $this->upsert('task_comments', (int) $row->id, 'task_comments', [
                'task_id' => $task,
                'user_id' => $author ?? $this->fallbackStaff(),
                'body' => Str::limit(($author === null ? "(Written by someone who is no longer in the CRM)\n" : '').$body, 20000, ''),
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }

        foreach ($this->hasTable('task_checklist_items') ? $this->rows('task_checklist_items', 'id') : [] as $row) {
            $task = $this->target('tasks', $row->taskid ?? null);
            $body = $this->clip($this->plain($row->description ?? null), 10000);
            if ($task === null || $body === null) {
                $this->skip('task_checklist_items', "checklist item #{$row->id} is empty or has no imported task");

                continue;
            }
            $created = $this->date($row->dateadded ?? null) ?? $this->now;
            $done = (int) ($row->finished ?? 0) === 1;
            $this->upsert('task_checklist_items', (int) $row->id, 'task_checklist_items', [
                'task_id' => $task, 'body' => $body, 'position' => max(0, min(65535, (int) ($row->list_order ?? 0))),
                // The legacy CRM kept who ticked an item but not when.
                'done_at' => $done ? $created : null, 'done_by' => $done ? $this->target('staff', $row->finished_from ?? null) : null,
                'created_by' => $this->staffId($row->addedfrom ?? null), 'created_at' => $created, 'updated_at' => $this->now,
            ]);
        }

        foreach ($this->hasTable('taskstimers') ? $this->rows('taskstimers', 'id') : [] as $row) {
            $task = $this->target('tasks', $row->task_id ?? null);
            $staff = $this->target('staff', $row->staff_id ?? null);
            [$start, $end] = [(int) ($row->start_time ?? 0), (int) ($row->end_time ?? 0)];
            if ($task === null || $staff === null || $start <= 0 || $end <= $start) {
                $this->skip('taskstimers', "timer #{$row->id} is still running or has no imported task or staff member");

                continue;
            }
            $minutes = (int) ceil(($end - $start) / 60);
            $note = $this->plain($row->note ?? null) ?: null;
            if ($minutes > TimeEntry::MAX_MINUTES) {
                // The same limit a forgotten timer has here; otherwise one of them adds months to a report.
                $hours = round($minutes / 60, 1);
                $note = trim("Timer left running for {$hours} hours in the old CRM; counted as ".(TimeEntry::MAX_MINUTES / 60).'. '.$note);
                $this->warnings[] = "timer #{$row->id} ran for {$hours} hours; it counts as ".(TimeEntry::MAX_MINUTES / 60).' hours, so check it.';
                [$minutes, $end] = [TimeEntry::MAX_MINUTES, $start + TimeEntry::MAX_MINUTES * 60];
            }
            $started = CarbonImmutable::createFromTimestampUTC($start);
            $this->upsert('taskstimers', (int) $row->id, 'time_entries', [
                'task_id' => $task, 'project_id' => DB::table('tasks')->where('id', $task)->value('project_id'), 'user_id' => $staff,
                'started_at' => $started, 'ended_at' => CarbonImmutable::createFromTimestampUTC($end), 'minutes' => $minutes,
                'note' => $this->clip($note, 300), 'created_at' => $started, 'updated_at' => $this->now,
            ]);
        }
    }

    /**
     * The Appointly booking page setup: services with the staff who offer them, company and staff hours,
     * and blocked days. The new page stays off until an admin turns it on at cutover.
     */
    private function bookingPage(): void
    {
        foreach ($this->hasTable('appointly_services') ? $this->rows('appointly_services', 'id') : [] as $row) {
            $id = $this->upsert('appointly_services', (int) $row->id, 'booking_services', [
                'name' => $this->clip($this->plain($row->name ?? null), 150) ?? 'Appointment',
                'description' => $this->clip($this->plain($row->description ?? null), 3000),
                'duration_minutes' => max(15, min(720, (int) ($row->duration ?? 0) ?: 60)),
                'buffer_before' => max(0, min(240, (int) ($row->buffer_before ?? 0))),
                'buffer_after' => max(0, min(240, (int) ($row->buffer_after ?? 0))),
                'price_cents' => is_numeric($row->price ?? null) && (float) $row->price > 0 ? (int) round((float) $row->price * 100) : null,
                'is_active' => (int) ($row->active ?? 1) === 1,
                'sort_order' => max(0, min(1000, (int) ($row->sort_order ?? 0))),
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
            if ($this->hasTable('appointly_service_staff')) {
                foreach ($this->rowsWhere('appointly_service_staff', 'service_id', $row->id) as $link) {
                    if ((int) ($link->is_provider ?? 1) === 1 && ($user = $this->target('staff', $link->staff_id ?? null)) !== null) {
                        DB::table('booking_service_staff')->insertOrIgnore(['booking_service_id' => $id, 'user_id' => $user]);
                    }
                }
            }
        }

        $weekdays = ['monday' => 1, 'tuesday' => 2, 'wednesday' => 3, 'thursday' => 4, 'friday' => 5, 'saturday' => 6, 'sunday' => 7];
        $time = fn (mixed $value): ?string => preg_match('/^([01]\d|2[0-3]):[0-5]\d/', (string) $value) === 1 ? substr((string) $value, 0, 5) : null;
        $hours = [];
        foreach ($this->hasTable('appointly_company_schedule') ? $this->rows('appointly_company_schedule', 'id') : [] as $row) {
            $day = $weekdays[strtolower((string) ($row->weekday ?? ''))] ?? null;
            if ($day !== null) {
                $hours[] = ['user_id' => null, 'weekday' => $day, 'is_open' => (int) ($row->is_enabled ?? 0) === 1,
                    'opens_at' => $time($row->start_time ?? null) ?? '08:00', 'closes_at' => $time($row->end_time ?? null) ?? '17:00'];
            }
        }
        foreach ($this->hasTable('appointly_staff_working_hours') ? $this->rows('appointly_staff_working_hours', 'id') : [] as $row) {
            $day = $weekdays[strtolower((string) ($row->weekday ?? ''))] ?? null;
            $user = $this->target('staff', $row->staff_id ?? null);
            // "Use company schedule" rows add nothing: without a row the staff member follows the company day.
            if ($day !== null && $user !== null && (int) ($row->use_company_schedule ?? 0) !== 1) {
                $hours[] = ['user_id' => $user, 'weekday' => $day, 'is_open' => (int) ($row->is_available ?? 0) === 1,
                    'opens_at' => $time($row->start_time ?? null) ?? '09:00', 'closes_at' => $time($row->end_time ?? null) ?? '17:00'];
            }
        }
        if ($hours !== []) {
            DB::table('booking_hours')->delete();
            foreach ($hours as $hour) {
                DB::table('booking_hours')->insert($hour);
                $this->count('appointly_working_hours', 'created');
            }
        }

        if ($this->hasTable('options')) {
            $blocked = json_decode((string) $this->legacy->table($this->prefix.'options')->where('name', 'appointly_blocked_days')->value('value'), true);
            $days = array_values(array_filter(is_array($blocked) ? $blocked : [], fn ($day): bool => is_string($day) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $day) === 1));
            $settings = DB::table('booking_page_settings')->where('id', 1)->exists();
            DB::table('booking_page_settings')->updateOrInsert(['id' => 1], ['blocked_days' => json_encode($days), 'updated_at' => $this->now]
                + ($settings ? [] : ['is_enabled' => false, 'days_ahead' => 60, 'min_notice_hours' => 2, 'created_at' => $this->now]));
        }
    }

    /** Appointly bookings become calendar visits. They stay staff-only: the legacy portal showed none of them. */
    private function visits(): void
    {
        foreach ($this->hasTable('appointly_appointments') ? $this->rows('appointly_appointments', 'id') : [] as $row) {
            $start = $this->date(trim(substr((string) ($row->date ?? ''), 0, 10).' '.($row->start_hour ?? '')));
            if ($start === null) {
                $this->skip('appointly_appointments', "appointment #{$row->id} has no readable date");

                continue;
            }
            $email = $this->email($row->email ?? null);
            $fromLead = ($row->source ?? null) === 'lead_related';
            $lead = $fromLead ? $this->target('leads', $row->contact_id ?? null) : null;
            $contact = $fromLead ? null : $this->target('contacts', $row->contact_id ?? null);
            if ($lead === null && $contact === null && $email !== null) {
                $contact = DB::table('users')->where('email', $email)->where('role', 'customer')->value('id');
                $lead = $contact === null ? DB::table('leads')->where('email', $email)->orderByDesc('id')->value('id') : null;
            }
            $status = (string) ($row->status ?? '');
            // A page booking: an outside visitor with no staff creator. Unanswered future ones wait for staff as requests.
            $online = ($row->source ?? null) === 'external' && empty($row->created_by);
            $key = preg_match('/^[A-Za-z0-9]{32,64}$/', (string) ($row->hash ?? '')) === 1
                && ! DB::table('appointments')->where('public_key', $row->hash)->where('id', '!=', $this->target('appointly_appointments', $row->id) ?? 0)->exists() ? $row->hash : null;
            $who = implode(', ', array_filter([$this->clip($row->name ?? null, 190), $row->email ?? null, $row->phone ?? null]));
            $id = $this->upsert('appointly_appointments', (int) $row->id, 'appointments', [
                'title' => $this->clip($this->plain($row->subject ?? null), 150) ?? 'Appointment',
                'starts_at' => $start,
                'ends_at' => $start->addMinutes(max(5, min(1440, (int) ($row->duration ?? 0) ?: 60))),
                'location' => $this->clip($this->plain($row->address ?? null), 255),
                'notes' => $this->clip(implode("\n\n", array_filter([
                    $this->plain($row->description ?? null), $this->plain($row->notes ?? null),
                    filled($row->cancel_notes ?? null) ? 'Cancelled: '.$this->plain($row->cancel_notes) : null,
                    $who !== '' ? 'Booked for: '.$who : null,
                ])), 20000),
                'status' => match (true) {
                    (int) ($row->cancelled ?? 0) === 1 || in_array($status, ['cancelled', 'no-show'], true) => 'cancelled',
                    (int) ($row->finished ?? 0) === 1 || $status === 'completed' || $start->isPast() => 'completed',
                    $status === 'pending' || ($online && $status === '') => 'requested',
                    default => 'scheduled',
                },
                'booking_service_id' => $this->target('appointly_services', $row->service_id ?? null),
                'booked_online' => $online,
                'contact_name' => $this->clip($this->plain($row->name ?? null), 190),
                'contact_email' => $email,
                'contact_phone' => $this->clip($this->plain($row->phone ?? null), 50),
                'public_key' => $key,
                'customer_account_id' => $contact === null ? null : DB::table('users')->where('id', $contact)->value('customer_account_id'),
                'lead_id' => $lead,
                'client_visible' => false,
                'created_by' => $this->staffId($row->created_by ?? null),
                'created_at' => $this->date($row->date_created ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
            $staff = [$row->provider_id ?? null];
            if ($this->hasTable('appointly_attendees')) {
                foreach ($this->rowsWhere('appointly_attendees', 'appointment_id', $row->id) as $attendee) {
                    $staff[] = $attendee->staff_id;
                }
            }
            foreach (array_unique(array_filter(array_map(fn ($person) => $this->target('staff', $person), $staff))) as $user) {
                DB::table('appointment_attendees')->insertOrIgnore(['appointment_id' => $id, 'user_id' => $user]);
            }
        }
    }

    /**
     * The online store (legacy products module): its services with category, price, sale price and picture
     * (from products/ in the uploads copy, the module's own uploads folder), and the orders customers placed,
     * linked to their imported invoices. Gift cards, coupons, reviews, referrals and variations are counted only.
     */
    private function onlineStore(): void
    {
        if (! $this->hasTable('product_master')) {
            return;
        }
        $categories = $this->hasTable('product_categories')
            ? $this->legacy->table($this->prefix.'product_categories')->pluck('p_category_name', 'p_category_id')->map(fn ($name): ?string => $this->clip(trim((string) $name), 120))->all()
            : [];
        $names = [];
        foreach ($this->rows('product_master', 'id') as $row) {
            $name = $this->clip(trim((string) ($row->product_name ?? '')), 180);
            $price = $this->cents($row->rate ?? null);
            if ($name === null || $price === null) {
                $this->skip('product_master', "store product #{$row->id} has no name or price");

                continue;
            }
            $names[(int) $row->id] = $name;
            $sale = $this->cents($row->sale_price ?? null);
            $sale = $sale !== null && $sale > 0 && $sale < $price ? $sale : null;
            $existing = $this->target('product_master', $row->id);
            $blob = $existing ? DB::table('store_products')->where('id', $existing)->value('image_blob') : null;
            $picture = basename((string) ($row->product_image ?? ''));
            $source = $this->uploads === null || $picture === '' ? null : rtrim($this->uploads, '/')."/products/{$picture}";
            if ($blob === null && $source !== null) {
                if (is_file($source)) {
                    $blob = (string) Str::uuid();
                    if (! $this->dryRun) {
                        $stream = fopen($source, 'rb');
                        Storage::disk('local')->writeStream('store-images/'.$blob, $stream);
                        is_resource($stream) && fclose($stream);
                    }
                } else {
                    $this->skip('product_master', "store picture products/{$picture} was not found in the uploads copy");
                }
            }
            $this->upsert('product_master', (int) $row->id, 'store_products', [
                'name' => $name, 'category' => $categories[$row->product_category_id ?? 0] ?? null,
                'description' => $this->clip($this->plain($row->product_description ?? null), 3000), 'unit' => null,
                'price_cents' => $price, 'sale_price_cents' => $sale,
                'sale_ends_on' => $sale === null ? null : $this->date($row->sale_price_end ?? null)?->toDateString(),
                'image_blob' => $blob, 'active' => true, 'created_by' => null, 'created_at' => $this->now, 'updated_at' => $this->now,
            ]);
        }
        // Variations: each chosen value sets the product's price ("Door size: 2 car garage" = $2,900). "No Selection" is the base price.
        $choices = [];
        if ($this->hasTable('product_variations') && $this->hasTable('variations') && $this->hasTable('variation_values')) {
            $p = $this->prefix;
            $rows = $this->legacy->table($p.'product_variations as pv')->leftJoin($p.'variations as v', 'v.id', '=', 'pv.variation_id')
                ->leftJoin($p.'variation_values as vv', 'vv.id', '=', 'pv.variation_value_id')
                ->orderBy('pv.product_id')->orderBy('pv.id')->get(['pv.id', 'pv.product_id', 'pv.rate', 'v.name as group_name', 'vv.value as label']);
            foreach ($rows as $row) {
                $label = $this->clip(trim((string) ($row->label ?? '')), 150);
                $choices[(int) $row->id] = ($label === null ? '' : trim(($row->group_name ? trim($row->group_name).': ' : '').$label));
                $product = $this->target('product_master', $row->product_id);
                $price = $this->cents($row->rate ?? null);
                if ($product === null || $label === null || $price === null || strcasecmp($label, 'No Selection') === 0) {
                    continue;
                }
                $this->upsert('product_variations', (int) $row->id, 'store_product_options', [
                    'store_product_id' => $product, 'group_name' => $this->clip(trim((string) ($row->group_name ?? '')), 100), 'label' => $label,
                    'price_cents' => $price, 'sort' => min(65535, (int) $row->id), 'created_at' => $this->now, 'updated_at' => $this->now,
                ]);
            }
        }
        $items = $this->hasTable('order_items') ? $this->legacy->table($this->prefix.'order_items')->orderBy('id')->get()->groupBy('order_id') : collect();
        foreach ($this->hasTable('order_master') ? $this->rows('order_master', 'id') : [] as $row) {
            $account = $this->target('clients', $row->clientid ?? null);
            if ($account === null) {
                $this->skip('order_master', "store order #{$row->id} has no imported customer");

                continue;
            }
            $lines = collect($items->get($row->id, []))->map(fn ($item): array => [
                'product_id' => $this->target('product_master', $item->product_id ?? null), 'option_id' => $this->target('product_variations', $item->product_variation_id ?? null),
                'name' => ($names[(int) ($item->product_id ?? 0)] ?? 'Removed product').(filled($choices[(int) ($item->product_variation_id ?? 0)] ?? null) ? ' ('.$choices[(int) $item->product_variation_id].')' : ''),
                'quantity' => max(1, (int) round((float) ($item->qty ?? 1))), 'unit_cents' => $this->cents($item->rate ?? null) ?? 0,
            ])->values()->all();
            $this->upsert('order_master', (int) $row->id, 'store_orders', [
                'sales_document_id' => $this->target('invoices', $row->invoice_id ?? null), 'customer_account_id' => $account, 'user_id' => null,
                'items' => json_encode($lines), 'total_cents' => $this->cents($row->total ?? null) ?? 0,
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->date($row->order_date ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
        foreach (['product_gift_cards' => 'gift cards', 'product_reviews' => 'product reviews', 'product_referral_codes' => 'referral codes', 'product_wishlist' => 'wishlist entries'] as $table => $label) {
            if ($this->hasTable($table) && ($count = $this->legacy->table($this->prefix.$table)->count()) > 0) {
                $this->notImported[] = "{$count} legacy store {$label} are not imported.";
            }
        }
        $off = $this->hasTable('options') && (string) $this->legacy->table($this->prefix.'options')->where('name', 'product_menu_disabled')->value('value') === '1';
        if (! $off && $names !== [] && ! $this->dryRun && ! DB::table('module_installations')->where('module_key', AddonRegistry::ONLINE_STORE)->exists()) {
            DB::table('module_installations')->insert(['module_key' => AddonRegistry::ONLINE_STORE, 'installed_at' => $this->now, 'created_at' => $this->now, 'updated_at' => $this->now]);
            $this->warnings[] = 'The online store was on in the old CRM, so it is on here too, at /store. Uninstall it under Add-ons if you don\'t want that.';
        }
    }

    /**
     * Job applicants (tblrec_candidate) with their screening answers, test scores, resumes and licenses. ID numbers,
     * religion, passwords and the other profile fields the form never asked for are left behind. Files come from
     * the module's own folder (modules/recruitment/uploads), copied into the uploads copy as recruitment/.
     */
    private function jobApplications(): void
    {
        if (! $this->hasTable('rec_candidate')) {
            return;
        }
        $statuses = [1 => 'new', 2 => 'reviewing', 3 => 'interview', 4 => 'interview', 5 => 'reviewing', 6 => 'hired', 7 => 'declined', 8 => 'declined'];
        $yes = fn (mixed $value): ?string => match (strtolower(trim((string) $value))) {
            'yes', '1', 'y', 'true' => 'yes', 'no', '0', 'n', 'false' => 'no', default => null
        };
        foreach ($this->rows('rec_candidate', 'id') as $row) {
            $email = $this->email($row->email ?? null);
            $first = $this->clip($this->plain($row->candidate_name ?? null), 100);
            if ($email === null || $first === null) {
                $this->skip('rec_candidate', "job applicant #{$row->id} has no name or email");

                continue;
            }
            $screening = json_decode((string) ($row->screening_answers ?? ''), true);
            $answers = array_filter([
                'legally_authorized' => $yes($row->legal_authorized_answer ?? null), 'driver_license' => $yes($row->driver_license_answer ?? null),
                'heights' => $yes($screening['heights'] ?? null), 'lift_50' => $yes($screening['lift_weight'] ?? null), 'overtime' => $yes($screening['overtime'] ?? null),
            ], fn (?string $answer): bool => $answer !== null);
            $scores = [];
            foreach ($this->hasTable('rec_candidate_assessments') ? $this->rowsWhere('rec_candidate_assessments', 'candidate_id', $row->id) : [] as $test) {
                $scores[(string) $test->assessment_type] = ['score' => round((float) $test->score), 'summary' => $this->clip($test->summary ?? null, 100)];
            }
            $skills = json_decode((string) ($row->skill ?? ''), true);
            $skills = is_array($skills) ? $skills : array_filter(array_map('trim', explode(',', (string) ($row->skill ?? ''))));
            $notes = array_filter([
                filled($row->criminal_record_answer ?? null) ? 'Criminal record question on the old form: '.$this->clip($row->criminal_record_answer, 200) : null,
                filled($row->construction_certificate ?? null) ? 'Construction certificate: '.$this->clip($row->construction_certificate, 200) : null,
                filled($row->vehicle_type ?? null) ? 'Vehicle: '.$this->clip($row->vehicle_type, 100) : null,
            ]);
            $id = $this->upsert('rec_candidate', (int) $row->id, 'job_applications', [
                'first_name' => $first, 'last_name' => $this->clip($this->plain($row->last_name ?? null), 100), 'email' => $email,
                'phone' => $this->clip($row->phonenumber ?? null, 50) ?? '', 'address' => $this->clip(trim((string) ($row->resident ?? ''), ' ,'), 300),
                'position' => $this->clip($row->application_position ?? null, 100) ?? 'Other', 'experience' => $this->clip($row->year_experience ?? null, 50),
                'available_on' => $this->date($row->available_date ?? null)?->toDateString(), 'employment_type' => $this->clip($row->employment_type ?? null, 50),
                'education' => $this->clip($row->education_level ?? null, 100),
                'skills' => json_encode(array_slice(array_values(array_map(fn ($skill): string => Str::limit((string) $skill, 60, ''), array_filter((array) $skills, 'is_scalar'))), 0, 20)),
                'answers' => json_encode($answers), 'about' => $this->clip($this->plain($row->introduce_yourself ?? null), 3000),
                'reference' => $this->clip(implode(' · ', array_filter([$row->reference_name ?? null, $row->reference_phone ?? null])), 200),
                'emergency_contact' => $this->clip(implode(' · ', array_filter([$row->emergency_name ?? null, $row->emergency_relation ?? null, $row->emergency_phone ?? null])), 200),
                'signed_name' => null, 'signed_at' => $this->date($row->signature_datetime ?? null), 'signed_ip' => $this->clip($row->signature_ip ?? null, 45),
                'assessments' => $scores === [] ? null : json_encode($scores),
                'status' => $statuses[(int) ($row->status ?? 1)] ?? 'new',
                'staff_notes' => $notes === [] ? null : implode("\n", $notes),
                'created_at' => $this->date($row->date_add ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
            foreach (['rec_cadidate_file' => ['resume', 'candidate/files'], 'rec_candidate_driver' => ['license', 'candidate/driver_licenses']] as $type => [$kind, $folder]) {
                foreach ($this->hasTable('files') ? $this->legacy->table($this->prefix.'files')->where('rel_type', $type)->where('rel_id', $row->id)->orderBy('id')->get() : [] as $file) {
                    $name = basename((string) ($file->file_name ?? ''));
                    $source = $this->uploads === null ? null : rtrim($this->uploads, '/')."/recruitment/{$folder}/{$row->id}/{$name}";
                    if ($source === null || $name === '' || ! is_file($source)) {
                        $this->skip('rec_candidate', "applicant file #{$file->id}: recruitment/{$folder}/{$row->id}/{$name} was not found in the uploads copy");

                        continue;
                    }
                    $existing = $this->target('rec_files', $file->id);
                    $blob = $existing ? DB::table('job_application_files')->where('id', $existing)->value('blob_id') : (string) Str::uuid();
                    if (! $this->dryRun && ! Storage::disk('local')->exists('job-applications/'.$blob)) {
                        $stream = fopen($source, 'rb');
                        Storage::disk('local')->writeStream('job-applications/'.$blob, $stream);
                        is_resource($stream) && fclose($stream);
                    }
                    $this->upsert('rec_files', (int) $file->id, 'job_application_files', [
                        'job_application_id' => $id, 'kind' => $kind, 'name' => Str::limit($name, 180, ''), 'blob_id' => $blob,
                        'size' => (int) min(filesize($source), 4294967295), 'created_at' => $this->date($file->dateadded ?? null) ?? $this->now, 'updated_at' => $this->now,
                    ]);
                }
            }
        }
        foreach (['rec_campaign' => 'job openings', 'rec_interview' => 'interview schedules', 'job_position' => 'job positions'] as $table => $label) {
            if ($this->hasTable($table) && ($count = $this->legacy->table($this->prefix.$table)->count()) > 0) {
                $this->notImported[] = "{$count} legacy {$label} are not imported: applicants choose a position on the new form, and interviews go on the calendar.";
            }
        }
    }

    /**
     * Video meetings become appointments with their join link and the staff who were in them. One that
     * was started but never closed in the old CRM counts as completed once its time has passed.
     */
    private function videoMeetings(): void
    {
        foreach ($this->hasTable('google_meet_meetings') ? $this->rows('google_meet_meetings', 'id') : [] as $row) {
            $start = $this->date($row->start_time ?? null);
            if ($start === null) {
                $this->skip('google_meet_meetings', "video meeting #{$row->id} has no start time");

                continue;
            }
            $end = $this->date($row->end_time ?? null);
            $end = $end !== null && $end->greaterThan($start) && $end->lessThanOrEqualTo($start->addDays(14)) ? $end : $start->addHour();
            $url = trim((string) ($row->meet_link ?? ''));
            $project = $this->target('projects', $row->project_id ?? null);
            $id = $this->upsert('google_meet_meetings', (int) $row->id, 'appointments', [
                'title' => $this->clip($this->plain($row->title ?? null) ?: $this->plain($row->subject ?? null), 150) ?? 'Video meeting',
                'starts_at' => $start, 'ends_at' => $end,
                'meeting_url' => Appointment::meetingUrl($url),
                'notes' => $this->clip(implode("\n\n", array_filter([
                    $this->plain($row->description ?? null), $this->plain($row->notes ?? null),
                    filled($row->recording_url ?? null) ? 'Recording: '.trim($row->recording_url) : null,
                ])), 20000),
                'status' => match (true) {
                    in_array($row->status ?? '', ['cancelled', 'canceled'], true) => 'cancelled',
                    ($row->status ?? '') === 'completed' || $end->isPast() => 'completed',
                    default => 'scheduled',
                },
                'project_id' => $project, 'customer_account_id' => $this->projectAccount($project),
                'client_visible' => false, 'created_by' => $this->staffId($row->created_by ?? null),
                'created_at' => $this->date($row->created_at ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
            $staff = [$row->created_by ?? null, $row->assigned_staff_id ?? null];
            foreach ($this->rowsWhere('google_meet_attendees', 'meeting_id', $row->id) as $attendee) {
                $staff[] = $attendee->staff_id ?? null;
            }
            foreach (array_unique(array_filter(array_map(fn ($person) => $this->target('staff', $person), $staff))) as $user) {
                DB::table('appointment_attendees')->insertOrIgnore(['appointment_id' => $id, 'user_id' => $user]);
            }
        }
    }

    /** Reminders on a lead, customer, project or task. Past ones arrive as already sent, so nobody is notified again. */
    /** Personal calendar events. Events of staff who were not imported have no calendar to go on. */
    private function calendarEvents(): void
    {
        if (! $this->hasTable('events')) {
            return;
        }
        foreach ($this->rows('events', 'eventid') as $row) {
            $owner = $this->target('staff', $row->userid ?? null);
            $starts = $this->date($row->start ?? null);
            if ($owner === null || $starts === null) {
                $this->skip('events', "calendar event #{$row->eventid} has no start date or belongs to staff who were not imported");

                continue;
            }
            $ends = $this->date($row->end ?? null);
            $color = is_string($row->color ?? null) && preg_match('/^#[0-9a-fA-F]{6}$/', trim($row->color)) ? strtolower(trim($row->color)) : null;
            $this->upsert('events', (int) $row->eventid, 'calendar_events', [
                'user_id' => $owner,
                'title' => $this->clip($this->plain($row->title ?? null) ?: 'Event', 150),
                'description' => $this->plain($row->description ?? null) ?: null,
                'starts_at' => $starts,
                'ends_at' => $ends !== null && $ends->greaterThanOrEqualTo($starts) ? $ends : null,
                'is_public' => (int) ($row->public ?? 0) === 1,
                'color' => $color,
                'created_at' => $starts,
                'updated_at' => $this->now,
            ]);
        }
    }

    /**
     * Bookmarks (suppliers, websites and phone numbers) and the sidebar links that lead outside the old
     * CRM. Sidebar links to the old CRM's own pages are left behind: those pages are in this CRM's menu.
     */
    private function staffLinks(): void
    {
        if ($this->hasTable('bookmarks')) {
            $places = $this->hasTable('bookmark_locations') ? $this->legacy->table($this->prefix.'bookmark_locations')->pluck('location_name', 'id')->all() : [];
            $tags = $this->hasTable('taggables') && $this->hasTable('tags') ? $this->legacy->table($this->prefix.'taggables')
                ->join($this->prefix.'tags', $this->prefix.'tags.id', '=', $this->prefix.'taggables.tag_id')->where('rel_type', 'bookmark')
                ->orderBy('tag_order')->get(['rel_id', 'name'])->groupBy('rel_id') : collect();
            foreach ($this->rows('bookmarks', 'id') as $row) {
                $title = $this->clip($this->plain($row->title ?? null), 150);
                if ($title === null) {
                    $this->skip('bookmarks', "bookmark #{$row->id} has no title");

                    continue;
                }
                $typed = trim((string) ($row->url ?? ''));
                $url = StaffLink::address($typed);
                $signup = StaffLink::address($row->registration_url ?? null);
                $this->upsert('bookmarks', (int) $row->id, 'staff_links', [
                    'title' => $title, 'url' => $url,
                    'group_name' => $this->clip($places[$row->location_id ?? 0] ?? null, 100),
                    'phone' => $this->clip($row->vendor_phone ?? null, 50), 'email' => $this->email($row->vendor_email ?? null),
                    'notes' => $this->clip(implode("\n\n", array_filter([
                        // The address box often held "N/A" or a name instead of an address.
                        $url === null && ! in_array(strtolower($typed), ['', 'n/a', 'na', '-'], true) ? $typed : null,
                        $this->plain($row->description ?? null), $this->plain($row->notes ?? null),
                        $signup === null ? null : 'Registration: '.$signup,
                    ])), 5000),
                    'tags' => json_encode(array_slice(RecordTag::clean([
                        ...collect($tags[$row->id] ?? [])->map(fn ($tag): string => Str::limit((string) $tag->name, 40, ''))->all(),
                        Str::limit((string) ($row->trade ?? ''), 40, ''), Str::limit((string) ($row->vendor_type ?? ''), 40, ''),
                    ]), 0, RecordTag::MAX)),
                    'is_private' => (int) ($row->only_me ?? 0) === 1,
                    'created_by' => $this->staffId($row->staff_id ?? null),
                    'created_at' => $this->date($row->created_date ?? null) ?? $this->now, 'updated_at' => $this->now,
                ]);
            }
            if ($this->hasTable('bookmark_vendor_documents') && ($count = $this->legacy->table($this->prefix.'bookmark_vendor_documents')->count()) > 0) {
                $this->notImported[] = "{$count} legacy document(s) on bookmarks are not imported: add them to the vendor's page under Vendors.";
            }
        }
        if (! $this->hasTable('smart_choice_links')) {
            return;
        }
        $old = strtolower(trim((string) $this->oldHost));
        foreach ($this->rows('smart_choice_links', 'id') as $row) {
            $url = StaffLink::address($row->url ?? null);
            $title = $this->clip($this->plain($row->title ?? null), 150);
            if ($url === null || $title === null || (int) ($row->is_active ?? 1) !== 1 || strtolower((string) parse_url($url, PHP_URL_HOST)) === $old
                || preg_match('~^/admin(/|$)~', (string) parse_url($url, PHP_URL_PATH)) === 1) {
                $this->skip('smart_choice_links', "sidebar link #{$row->id} is off or leads to a page of the old CRM");

                continue;
            }
            $limited = array_filter([$row->visible_to_roles ?? null, $row->visible_to_staff ?? null], fn ($list) => ! in_array(trim((string) $list), ['', 'NULL'], true));
            $this->upsert('smart_choice_links', (int) $row->id, 'staff_links', [
                'title' => $title, 'url' => $url, 'group_name' => $this->clip($row->category ?? null, 100),
                'notes' => $this->clip($this->plain($row->notes ?? null), 5000), 'tags' => '[]',
                // A link meant for some people stays with whoever added it, who can open it to everyone.
                'is_private' => $limited !== [],
                'created_by' => $this->staffId($row->created_by ?? null),
                'created_at' => $this->date($row->datecreated ?? null) ?? $this->now, 'updated_at' => $this->now,
            ]);
        }
    }

    /** Personal to-do items (tbltodos). Finished ones land in Done; the rest in To do, in their old order. */
    private function todos(): void
    {
        if (! $this->hasTable('todos')) {
            return;
        }
        foreach ($this->rows('todos', 'todoid') as $row) {
            $owner = $this->target('staff', $row->staffid ?? null);
            $body = $this->clip($this->plain($row->description ?? null), 1000);
            if ($owner === null || $body === '') {
                $this->skip('todos', "to-do item #{$row->todoid} is empty or belongs to staff who were not imported");

                continue;
            }
            $done = (int) ($row->finished ?? 0) === 1;
            $added = $this->date($row->dateadded ?? null) ?? $this->now;
            $this->upsert('todos', (int) $row->todoid, 'todos', [
                'user_id' => $owner,
                'body' => $body,
                'status' => $done ? 'done' : 'todo',
                'position' => (int) ($row->item_order ?? 0),
                'done_at' => $done ? ($this->date($row->datefinished ?? null) ?? $added) : null,
                'created_at' => $added,
                'updated_at' => $this->now,
            ]);
        }
    }

    private function reminders(): void
    {
        $sources = ['lead' => 'leads', 'customer' => 'clients', 'project' => 'projects', 'task' => 'tasks'];
        foreach ($this->hasTable('reminders') ? $this->rows('reminders', 'id') : [] as $row) {
            $type = (string) ($row->rel_type ?? '');
            $subject = isset($sources[$type]) ? $this->target($sources[$type], $row->rel_id ?? null) : null;
            if ($subject === null && ($subject = $this->target('clients', $row->customer ?? null)) !== null) {
                $type = 'customer';
            }
            $user = $this->target('staff', $row->staff ?? null);
            $at = $this->date($row->date ?? null);
            if ($subject === null || $user === null || $at === null) {
                $this->skip('reminders', "reminder #{$row->id} has no imported lead, customer, project or task, or no staff member");

                continue;
            }
            $this->upsert('reminders', (int) $row->id, 'reminders', [
                'user_id' => $user, 'created_by' => $this->target('staff', $row->creator ?? null) ?? $user,
                'subject_type' => $type, 'subject_id' => $subject, 'remind_at' => $at,
                'note' => $this->clip($this->plain($row->description ?? null), 500) ?? 'Reminder',
                'notified_at' => (int) ($row->isnotified ?? 0) === 1 || $at->isPast() ? $at : null,
                'done_at' => (int) ($row->is_complete ?? 0) === 1 ? $at : null,
                'created_at' => $at->min($this->now), 'updated_at' => $this->now,
            ]);
        }
    }

    /**
     * Notes on customers and projects, and project discussions (the legacy CRM had a handful, none
     * answered). All arrive as staff notes; nothing becomes visible to a customer.
     */
    /** Notes-module kinds that belong to one person: their own notes, saved snippets and prompts. */
    private const PERSONAL_NOTES = ['personal_note', 'custom_note', 'crm_note'];

    /**
     * A note about a team member (only people who manage the team see it, as with pay details), or
     * one of someone's own notes, which becomes a personal note only they see. The legacy module
     * showed every note to everyone with its view right; the new CRM is stricter.
     */
    private function staffNote(callable $save, object $row, string $type): void
    {
        $extra = array_filter([
            ($row->priority ?? '') === 'urgent' ? 'Marked urgent in the old CRM.' : null,
            ($row->note_type ?? '') === 'important' ? 'Marked important in the old CRM.' : null,
            trim((string) ($row->note_tags ?? '')) !== '' ? 'Tags: '.Str::limit(trim((string) $row->note_tags), 200, '') : null,
        ]);
        $title = ($row->note_title ?? null) ?: ($row->title ?? null);
        if ($type === 'staff') {
            $save('notes', $row, 'staff', $this->target('staff', $row->rel_id ?? null), $row->addedfrom ?? null, $title, $row->description ?? null, $row->dateadded ?? null,
                ($row->note_visibility ?? 'normal') === 'personal', (int) ($row->is_pinned ?? 0) === 1, implode("\n", $extra));

            return;
        }
        $owner = ((int) ($row->assigned_staff_id ?? 0)) ?: (((int) ($row->rel_id ?? 0)) ?: ($row->addedfrom ?? null));
        $save('notes', $row, 'personal', $this->target('staff', $owner), $owner, $title, $row->description ?? null, $row->dateadded ?? null,
            true, (int) ($row->is_pinned ?? 0) === 1, implode("\n", $extra));
    }

    private function recordNotes(): void
    {
        $save = function (string $source, object $row, string $type, ?int $subject, mixed $author, mixed $title, mixed $html, mixed $date, bool $private = false, bool $pinned = false, string $extra = ''): void {
            // Plain-text notes have line breaks but no tags; SafeHtml reads line breaks from tags.
            $html = (string) ($html ?? '');
            $body = trim(SafeHtml::lines(preg_match('/<(p|br|div|li|h[1-6]|table)\b/i', $html) === 1 ? $html : nl2br($html))."\n\n".$extra);
            $title = $this->clip(Str::squish((string) $this->plain($title)), 150);
            if ($subject === null || ($body === '' && $title === null)) {
                $this->skip($source, "{$source} #{$row->id} is empty or has no imported {$type}");

                return;
            }
            $user = $this->target('staff', $author);
            if ($private && $user === null) {
                $this->skip($source, "{$source} #{$row->id} is private to someone who was not imported");

                return;
            }
            if (mb_strlen($body) > 10000) {
                $this->warnings[] = "{$source} #{$row->id} was longer than a note allows and was shortened.";
            }
            $created = $this->date($date) ?? $this->now;
            $this->upsert($source, (int) $row->id, 'record_notes', [
                'subject_type' => $type, 'subject_id' => $subject, 'user_id' => $user,
                'title' => $title, 'body' => $body === '' ? (string) $title : Str::limit($body, 10000, ''),
                'is_private' => $private, 'is_pinned' => $pinned, 'created_at' => $created, 'updated_at' => $this->now,
            ]);
        };

        $copied = [];
        $sources = ['customer' => 'clients', 'project' => 'projects'];
        foreach ($this->hasTable('notes') ? $this->rows('notes', 'id', false) : [] as $row) {
            if (($row->legacy_source_table ?? null) === 'project_notes') {
                $copied[] = (int) $row->legacy_source_id;
            }
            $type = (string) ($row->rel_type ?? '');
            if (in_array($type, ['staff', ...self::PERSONAL_NOTES], true)) {
                $this->count('notes', 'read');
                $this->staffNote($save, $row, $type);

                continue;
            }
            if (! isset($sources[$type])) {
                continue;
            }
            $this->count('notes', 'read');
            $contacted = $this->local($row->date_contacted ?? null);
            $save('notes', $row, $type, $this->target($sources[$type], $row->rel_id ?? null), $row->addedfrom ?? null, $row->title ?? null, $row->description ?? null, $row->dateadded ?? null,
                ($row->note_visibility ?? 'normal') === 'personal', (int) ($row->is_pinned ?? 0) === 1, $contacted === null ? '' : 'Contacted on '.$contacted->format('M j, Y'));
        }
        // The notes add-on copied older project notes into its own table; the rest were only ever shown to their author.
        foreach ($this->hasTable('project_notes') ? $this->rows('project_notes', 'id') : [] as $row) {
            if (! in_array((int) $row->id, $copied, true)) {
                $save('project_notes', $row, 'project', $this->target('projects', $row->project_id ?? null), $row->staff_id ?? null, $row->title ?? null, $row->content ?? null, $row->dateadded ?? null, private: true);
            }
        }
        foreach ($this->hasTable('projectdiscussions') ? $this->rows('projectdiscussions', 'id') : [] as $row) {
            $lines = [(int) ($row->show_to_customer ?? 0) === 1 ? 'From a project discussion the customer could see in the old CRM.' : 'From a project discussion in the old CRM.'];
            foreach ($this->rowsWhere('projectdiscussioncomments', 'discussion_id', $row->id) as $comment) {
                if (($comment->discussion_type ?? 'regular') === 'regular') {
                    $lines[] = trim(($comment->fullname ?? '') ?: 'Someone').': '.SafeHtml::lines((string) $comment->content);
                }
            }
            $save('projectdiscussions', $row, 'project', $this->target('projects', $row->project_id ?? null), $row->staff_id ?? null, $row->subject ?? null, $row->description ?? null, $row->datecreated ?? null, extra: implode("\n\n", $lines));
        }
    }

    /** The project activity feed, in the new CRM's words. */
    private function timeline(): void
    {
        if (! $this->hasTable('project_activity')) {
            return;
        }
        $sentences = [
            'project_activity_created' => ['project.created', 'created the project'],
            'project_activity_updated' => ['project.updated', 'updated the project'],
            'project_status_updated' => ['project.updated', 'changed the project status to :what'],
            'project_marked_as_finished' => ['project.updated', 'marked the project finished'],
            'project_activity_added_team_member' => ['team.added', 'added :what to the team'],
            'project_activity_removed_team_member' => ['team.removed', 'removed :what from the team'],
            'project_activity_uploaded_file' => ['file.added', 'attached :what'],
            'project_activity_project_file_removed' => ['file.removed', 'removed the file :what'],
            'project_activity_new_task_assignee' => ['task.updated', 'assigned :what'],
            'project_activity_task_assignee_removed' => ['task.updated', 'unassigned :what'],
            'project_activity_task_marked_complete' => ['task.status', 'completed :what'],
            'project_activity_task_unmarked_complete' => ['task.status', 'reopened :what'],
            'not_project_activity_task_status_changed' => ['task.status', 'changed the status of :what'],
            'project_activity_marked_all_tasks_as_complete' => ['task.status', 'marked all tasks complete'],
            'project_activity_task_deleted' => ['task.trashed', 'deleted the task :what'],
            'project_activity_new_task_comment' => ['comment.added', 'commented on :what'],
            'project_activity_new_task_attachment' => ['file.added', 'attached a file to :what'],
            'project_activity_recorded_timesheet' => ['time.logged', 'logged :what'],
            'project_activity_recorded_expense' => ['expense.added', 'recorded an expense: :what'],
            'project_activity_invoiced_project' => ['invoice.created', 'invoiced the project: :what'],
            'project_activity_created_milestone' => ['milestone.created', 'added milestone :what'],
            'project_activity_created_discussion' => ['discussion.added', 'started the discussion :what'],
            'project_activity_updated_discussion' => ['discussion.added', 'updated the discussion :what'],
        ];
        $statuses = $this->projectStatusNames();
        $files = $this->hasTable('project_files') ? $this->legacy->table($this->prefix.'project_files')->whereNotNull('original_file_name')->pluck('original_file_name', 'file_name')->all() : [];
        $tasks = [];
        foreach ($this->rows('project_activity', 'id') as $row) {
            $project = $this->target('projects', $row->project_id ?? null);
            if ($project === null) {
                $this->skip('project_activity', "project activity #{$row->id} has no imported project");

                continue;
            }
            $key = (string) ($row->description_key ?? '');
            $what = (string) preg_replace_callback('#<seconds>(\d+)</seconds>(?:\s*<br\s*/?>)?#', fn (array $m) => round((int) $m[1] / 3600, 1).' hours on', (string) ($row->additional_data ?? ''));
            $what = (string) preg_replace_callback('#<lang>project_status_(\d+)</lang>#', fn (array $m) => $statuses[(int) $m[1]] ?? 'another status', $what);
            $what = Str::squish((string) $this->plain(preg_replace('#<lang>.*?</lang>#', ' ', $what)));
            $what = $files[$what] ?? $what;
            [$action, $sentence] = $sentences[$key] ?? ['project.updated', str_replace('_', ' ', (string) preg_replace('/^(not_)?project_(activity_)?/', '', $key)).($what === '' ? '' : ': :what')];
            $tasks[$project] ??= DB::table('tasks')->where('project_id', $project)->pluck('id', 'name')->mapWithKeys(fn ($id, $name) => [Str::squish((string) $name) => $id])->all();
            $task = Str::startsWith($action, ['task.', 'comment.', 'time.']) ? ($tasks[$project][$what] ?? null) : null;
            $this->upsert('project_activity', (int) $row->id, 'project_activities', [
                'project_id' => $project, 'task_id' => $task,
                'user_id' => $this->target('contacts', $row->contact_id ?? null) ?? $this->target('staff', $row->staff_id ?? null),
                'action' => $action,
                'summary' => Str::limit(str_replace(':what', $what === '' ? 'something' : $what, $sentence), 297),
                'created_at' => $this->date($row->dateadded ?? null) ?? $this->now,
            ]);
        }
    }

    /** @return array<int, string> the legacy project statuses: the built-in five and the ones staff added */
    private function projectStatusNames(): array
    {
        $names = [1 => 'Not started', 2 => 'In progress', 3 => 'On hold', 4 => 'Finished', 5 => 'Cancelled'];
        if ($this->hasTable('si_custom_status')) {
            $names += $this->legacy->table($this->prefix.'si_custom_status')->where('relto', 'projects')->pluck('name', 'id')->all();
        }

        return $names;
    }

    // ----- Accounting ---------------------------------------------------------------------

    /**
     * The legacy accounting module's chart of accounts (tblacc_accounts) and its automatic posting
     * settings. Its postings (tblacc_account_history) are not copied: every imported invoice, credit
     * note, payment and expense is posted again with the same rules, which also covers the records
     * the old module never posted. Accounts are matched by legacy id, then by built-in role, then by
     * name, so a re-run updates them. Settings already chosen in the new CRM are kept.
     */
    /** @var array<int, true> accounts that came from the legacy module's stock list rather than Smart Choice's own names */
    private array $stockAccounts = [];

    private function accountingChart(): void
    {
        if (! $this->hasTable('acc_accounts')) {
            return;
        }
        $types = array_flip(array_map(fn (array $type): int => $type['legacy'], AccountTypes::TYPES));
        $rows = iterator_to_array($this->rows('acc_accounts', 'id'), false);
        foreach ($rows as $row) {
            $type = $types[(int) ($row->account_type_id ?? 0)] ?? null;
            $keyName = trim((string) ($row->key_name ?? ''));
            $name = $this->clip($this->plain($row->name ?? null), 120) ?: (self::ACCOUNT_LABELS[$keyName] ?? null)
                ?: $this->clip(Str::ucfirst(str_replace('_', ' ', preg_replace('/^acc_/', '', $keyName))), 120);
            if ($type === null || blank($name)) {
                $this->skip('acc_accounts', "account #{$row->id} has no known type or no name");

                continue;
            }
            [$detailType, $detail] = self::ACCOUNT_DETAILS[(int) ($row->account_detail_type_id ?? 0)] ?? [null, null];
            // The Finance Setup Sync filed payment methods (Cash, Zelle, ACH…) as income; they are where money lands.
            if ($type === 'income' && (int) ($row->account_detail_type_id ?? 0) === 84 && str_contains((string) ($row->description ?? ''), 'Finance Setup Sync')) {
                [$type, $detailType, $detail] = ['bank', 'bank', 'Bank'];
            }
            $systemKey = self::ACCOUNT_KEYS[$keyName] ?? null;
            $target = $this->target('acc_accounts', $row->id);
            if ($target === null) {
                $match = ($systemKey !== null ? DB::table('ledger_accounts')->where('system_key', $systemKey)->value('id') : null)
                    ?? DB::table('ledger_accounts')->whereRaw('lower(name) = ?', [mb_strtolower($name)])->whereNotIn('id', array_values($this->map['acc_accounts'] ?? []))->value('id');
                if ($match !== null) {
                    $this->remember('acc_accounts', (int) $row->id, 'ledger_accounts', (int) $match);
                    $target = (int) $match;
                }
            }
            // Names are unique here; a repeated legacy name gets its legacy number or id.
            if (DB::table('ledger_accounts')->whereRaw('lower(name) = ?', [mb_strtolower($name)])->where('id', '!=', $target ?? 0)->exists()) {
                $name = $this->clip($name, 100).' ('.(filled($row->number ?? null) ? trim((string) $row->number) : '#'.$row->id).')';
            }
            $number = $this->clip(preg_replace('/[^A-Za-z0-9.\-]/', '', (string) ($row->number ?? '')), 20) ?: null;
            if ($number !== null && DB::table('ledger_accounts')->where('number', $number)->where('id', '!=', $target ?? 0)->exists()) {
                $number = null;
            }
            $values = [
                'name' => $name,
                'number' => $number,
                'type' => $type,
                // The legacy Finance Setup Sync filed Smart Choice's own expense accounts under an income detail type; those keep none.
                'detail_type' => $detailType === $type ? $detail : null,
                'description' => str_contains((string) ($row->description ?? ''), 'Finance Setup Sync') ? null : $this->clip($this->plain($row->description ?? null), 500),
                'active' => (int) ($row->active ?? 1) === 1,
                'updated_at' => $this->now,
            ];
            if ($target === null || ! DB::table('ledger_accounts')->where('id', $target)->whereNotNull('system_key')->exists()) {
                $values['system_key'] = $systemKey !== null && ! DB::table('ledger_accounts')->where('system_key', $systemKey)->exists() ? $systemKey : null;
            } else {
                unset($values['type']); // Built-in accounts keep their type.
            }
            $newId = $this->upsert('acc_accounts', (int) $row->id, 'ledger_accounts', $values + ['created_at' => $this->now]);
            if (blank($row->name ?? null)) {
                $this->stockAccounts[$newId] = true;
            }
        }
        $this->loadMap();
        foreach ($rows as $row) {
            $id = $this->target('acc_accounts', $row->id);
            $parent = $this->target('acc_accounts', $row->parent_account ?? null);
            if ($id !== null && $parent !== null && $parent !== $id) {
                DB::table('ledger_accounts')->where('id', $id)->update(['parent_id' => $parent]);
            }
        }
        $this->accountingSettings();
    }

    /** Legacy tbloptions automatic-conversion settings => the new posting settings, filling only what is not chosen yet. */
    private function accountingSettings(): void
    {
        $options = $this->hasTable('options')
            ? $this->legacy->table($this->prefix.'options')->where('name', 'like', 'acc_%')->pluck('value', 'name')->map(fn ($value) => trim((string) $value))->all()
            : [];
        $settings = LedgerSettings::current();
        $stored = DB::table('crm_settings')->where('key', LedgerSettings::KEY)->exists();
        $groups = ['receivable' => ['asset'], 'sales' => ['income'], 'discounts' => ['income', 'expense'], 'sales_tax' => ['liability'], 'deposit' => ['asset'], 'expense' => ['expense'], 'paid_from' => ['asset', 'liability']];
        $types = DB::table('ledger_accounts')->pluck('type', 'id')->all();
        foreach (self::ACCOUNT_OPTIONS as $role => $option) {
            $id = $this->target('acc_accounts', $options[$option] ?? null);
            if ($settings['accounts'][$role] === null && $id !== null) {
                if (in_array(AccountTypes::group($types[$id] ?? ''), $groups[$role], true)) {
                    $settings['accounts'][$role] = $id;
                } else {
                    $this->warnings[] = "Legacy accounting setting {$option} points at an account of the wrong kind; choose the {$role} account in Accounting settings.";
                }
            }
        }
        if (! $stored) {
            foreach (self::AUTO_OPTIONS as $kind => $option) {
                if (isset($options[$option])) {
                    $settings['auto'][$kind] = $options[$option] === '1';
                }
            }
            $settings['basis'] = ($options['acc_accounting_method'] ?? '') === 'cash' ? 'cash' : 'accrual';
            $month = array_search(strtolower($options['acc_first_month_of_financial_year'] ?? ''), ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], true);
            $settings['year_start_month'] = $month === false ? 1 : $month + 1;
        }
        // Expense categories go to the imported expense account whose name fits, unless one is chosen already.
        $expenseAccounts = DB::table('ledger_accounts')->whereIn('id', array_values($this->map['acc_accounts'] ?? []))
            ->whereIn('type', AccountTypes::typesIn('expense'))->where('active', true)->orderByRaw('system_key is not null')->orderBy('id')->get(['id', 'name', 'detail_type']);
        $named = $expenseAccounts->filter(fn (object $account): bool => ! isset($this->stockAccounts[(int) $account->id]))->concat($expenseAccounts->filter(fn (object $account): bool => isset($this->stockAccounts[(int) $account->id])));
        foreach (self::CATEGORY_WORDS as $category => $patterns) {
            if ($settings['expense_categories'][$category] !== null) {
                continue;
            }
            foreach ($patterns as $pattern) {
                $match = $named->first(fn (object $account): bool => preg_match($pattern, $account->name) === 1);
                if ($match !== null) {
                    $settings['expense_categories'][$category] = (int) $match->id;

                    break;
                }
            }
        }
        LedgerSettings::save($settings, null);
        $this->count('acc_settings', 'updated');
    }

    // ----- Helpers ------------------------------------------------------------------------

    private function upsert(string $source, int $id, string $table, array $values): int
    {
        $existing = $this->target($source, $id);
        if ($existing !== null && DB::table($table)->where('id', $existing)->exists()) {
            if (($values['created_at'] ?? $this->now) === $this->now) {
                unset($values['created_at']); // No legacy date: keep the day it was first imported.
            }
            DB::table($table)->where('id', $existing)->update($values);
            $this->count($source, 'updated');

            return $existing;
        }
        $newId = DB::table($table)->insertGetId($values);
        $this->remember($source, $id, $table, $newId);
        $this->count($source, 'created');

        return $newId;
    }

    private function remember(string $source, int $id, string $table, int $newId): void
    {
        DB::table('legacy_records')->updateOrInsert(['source' => $source, 'source_id' => $id],
            ['target' => $table, 'target_id' => $newId, 'created_at' => $this->now, 'updated_at' => $this->now]);
        $this->map[$source][$id] = $newId;
    }

    private function loadMap(): void
    {
        $this->map = [];
        foreach (DB::table('legacy_records')->get(['source', 'source_id', 'target_id']) as $row) {
            $this->map[$row->source][(int) $row->source_id] = (int) $row->target_id;
        }
    }

    private function target(string $source, mixed $id): ?int
    {
        return is_numeric($id) && (int) $id > 0 ? ($this->map[$source][(int) $id] ?? null) : null;
    }

    private function staffId(mixed $legacyId): int
    {
        return $this->target('staff', $legacyId) ?? $this->fallbackStaff();
    }

    private function fallbackStaff(): int
    {
        $this->fallbackStaff ??= DB::table('users')->where('role', 'admin')->whereNull('disabled_at')->orderBy('id')->value('id');
        if ($this->fallbackStaff === null) {
            throw new \RuntimeException('Import staff first, or create an active administrator to own records with no legacy author.');
        }

        return $this->fallbackStaff;
    }

    private function rows(string $table, string $key, bool $count = true): iterable
    {
        if (! $this->hasTable($table)) {
            $this->warnings[] = "Legacy table {$this->prefix}{$table} was not found; skipped.";

            return [];
        }
        $rows = $this->legacy->table($this->prefix.$table)->orderBy($key)->lazyById(500, $key);
        foreach ($rows as $row) {
            if ($count) {
                $this->count($table, 'read');
            }
            yield $row;
        }
    }

    private function rowsWhere(string $table, string $column, mixed $value): iterable
    {
        return $this->hasTable($table) ? $this->legacy->table($this->prefix.$table)->where($column, $value)->get() : [];
    }

    /** @var array<string, bool> */
    private array $tables = [];

    /**
     * The new CRM's language for a legacy language folder name ("spanish", "english"). Blank means
     * the legacy system language (tbloptions active_language). Anything else reads in English.
     */
    private function legacyLocale(mixed $language): string
    {
        $language = strtolower(trim((string) $language));
        if ($language === '') {
            $this->systemLanguage ??= $this->hasTable('options')
                ? strtolower(trim((string) $this->legacy->table($this->prefix.'options')->where('name', 'active_language')->value('value')))
                : 'english';
            $language = $this->systemLanguage;
        }

        return str_starts_with($language, 'spanish') || $language === 'es' ? 'es' : 'en';
    }

    /** A legacy customer's language (tblclients.default_language), or blank. */
    private function clientLanguage(mixed $client): string
    {
        if ($this->clientLanguages === null) {
            $this->clientLanguages = $this->hasTable('clients') && $this->legacy->getSchemaBuilder()->hasColumn($this->prefix.'clients', 'default_language')
                ? $this->legacy->table($this->prefix.'clients')->pluck('default_language', 'userid')->map(fn ($value): string => (string) $value)->all()
                : [];
        }

        return $this->clientLanguages[(int) $client] ?? '';
    }

    private function hasTable(string $table): bool
    {
        return $this->tables[$table] ??= $this->legacy->getSchemaBuilder()->hasTable($this->prefix.$table);
    }

    /**
     * Copies images that article HTML loads from the old CRM's uploads folder (an absolute or relative
     * address whose path starts with uploads/) out of the uploads copy into the new CRM, and points the
     * HTML at /content-images/{hash}. A file that isn't in the uploads copy keeps its old address, so
     * images on other sites are left as they are. The same legacy file is stored once, and a re-run
     * reuses it.
     */
    private function localImages(string $html, string $where): string
    {
        return preg_replace_callback('/(<img\b[^>]*?\bsrc\s*=\s*)(["\'])([^"\']+)\2/i', function (array $match) use ($where): string {
            $src = html_entity_decode(trim($match[3]), ENT_QUOTES | ENT_HTML5);
            $scheme = strtolower((string) parse_url($src, PHP_URL_SCHEME));
            $relative = rawurldecode(ltrim((string) parse_url($src, PHP_URL_PATH), '/'));
            if (! in_array($scheme, ['', 'http', 'https'], true) || ! preg_match('#^uploads/#', $relative) || str_contains($relative, '..')) {
                return $match[0];
            }
            $file = $this->uploads === null ? null : rtrim($this->uploads, '/').'/'.substr($relative, strlen('uploads/'));
            $mime = $file !== null && is_file($file) && filesize($file) <= ContentImage::MAX_BYTES ? (@getimagesize($file)['mime'] ?? null) : null;
            if (! in_array($mime, ContentImage::TYPES, true)) {
                $this->skip('content_images', "{$where}: image {$relative} was not found in the uploads copy (or isn't a JPEG, PNG, GIF or WebP under 5 MB); it keeps its old address");

                return $match[0];
            }
            $key = sha1($relative);
            $hash = DB::table('content_images')->where('source_key', $key)->value('hash');
            if ($hash === null) {
                $hash = Str::random(40);
                if (! $this->dryRun) {
                    $stream = fopen($file, 'rb');
                    Storage::disk('local')->writeStream('content-images/'.$hash, $stream);
                    is_resource($stream) && fclose($stream);
                    DB::table('content_images')->insert(['hash' => $hash, 'mime' => $mime, 'size' => (int) filesize($file), 'source_key' => $key, 'created_at' => $this->now]);
                }
            }

            return $match[1].$match[2].'/content-images/'.$hash.$match[2];
        }, $html) ?? $html;
    }

    /**
     * The legacy final inspection gate is on when a project field named like "Permit needed?" or
     * "Permit required" holds yes, 1 or required (sc_admin_fixes permit_controls.php).
     *
     * @param  array<string, string>  $values
     */
    /**
     * The project "Scope of Work" custom field, kept whole (customFields() clips values) as plain text
     * with its line breaks, because the execution schedule reads its "Day N:" lines.
     *
     * @return array<int, string>
     */
    private function scopesOfWork(): array
    {
        if (! $this->hasTable('customfields') || ! $this->hasTable('customfieldsvalues')) {
            return [];
        }
        $ids = $this->legacy->table($this->prefix.'customfields')->where('fieldto', 'projects')->get(['id', 'name'])
            ->filter(fn ($field) => preg_match(self::SCOPE_FIELD, (string) $field->name) === 1)->pluck('id')->all();
        $scopes = [];
        foreach ($ids === [] ? [] : $this->legacy->table($this->prefix.'customfieldsvalues')->where('fieldto', 'projects')->whereIn('fieldid', $ids)->get() as $row) {
            $text = Str::limit(ProjectScope::text((string) $row->value), 60000, '');
            if ($text !== '') {
                $scopes[(int) $row->relid] ??= $text;
            }
        }

        return $scopes;
    }

    private function permitRequired(array $values): bool
    {
        foreach ($values as $label => $value) {
            if (preg_match(self::PERMIT_FIELD, trim($label)) === 1) {
                foreach (explode(',', strtolower($value)) as $part) {
                    if (in_array(trim($part), ['yes', '1', 'required'], true)) {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    /** @return array<int, array<string, string>> record id => label => value */
    private function customFields(string $for): array
    {
        if (! $this->hasTable('customfields') || ! $this->hasTable('customfieldsvalues')) {
            return [];
        }
        $labels = $this->legacy->table($this->prefix.'customfields')->where('fieldto', $for)->pluck('name', 'id');
        $values = [];
        foreach ($this->legacy->table($this->prefix.'customfieldsvalues')->where('fieldto', $for)->get() as $row) {
            if (isset($labels[$row->fieldid]) && filled($row->value)) {
                $values[(int) $row->relid][Str::limit((string) $labels[$row->fieldid], 80, '')] = Str::limit($this->fieldText((string) $row->value), 20000, '');
            }
        }

        return $values;
    }

    /** @return list<string> */
    private function tags(string $type, int $id): array
    {
        if (! $this->hasTable('taggables') || ! $this->hasTable('tags')) {
            return [];
        }

        return $this->legacy->table($this->prefix.'taggables')
            ->join($this->prefix.'tags', $this->prefix.'tags.id', '=', $this->prefix.'taggables.tag_id')
            ->where('rel_type', $type)->where('rel_id', $id)->limit(20)
            ->pluck($this->prefix.'tags.name')->map(fn ($tag) => Str::limit((string) $tag, 40, ''))->unique()->values()->all();
    }

    private function notes(string $type, int $id): iterable
    {
        return $this->hasTable('notes') ? $this->legacy->table($this->prefix.'notes')->where('rel_type', $type)->where('rel_id', $id)->orderBy('id')->get() : [];
    }

    /** @return list<int> */
    private function idList(mixed $value): array
    {
        if (! is_string($value) || trim($value) === '') {
            return [];
        }
        $decoded = json_decode($value, true);
        $parts = is_array($decoded) ? $decoded : preg_split('/[^0-9]+/', $value);

        return array_values(array_filter(array_map('intval', $parts ?: [])));
    }

    private function count(string $table, string $what): void
    {
        $this->report[$table] ??= ['read' => 0, 'created' => 0, 'updated' => 0, 'skipped' => 0];
        $this->report[$table][$what]++;
    }

    private function skip(string $table, string $why): void
    {
        $this->count($table, 'skipped');
        $this->warnings[] = $why;
    }

    private function email(mixed $value): ?string
    {
        $email = Str::lower(trim((string) $value));

        return filter_var($email, FILTER_VALIDATE_EMAIL) && strlen($email) <= 254 ? $email : null;
    }

    private function name(string $first, string $last, string $fallback): string
    {
        $name = trim(trim($first).' '.trim($last));

        return Str::limit($name !== '' ? $name : $fallback, 200, '');
    }

    private function clip(mixed $value, int $max): ?string
    {
        $text = trim((string) $value);

        return $text === '' ? null : Str::limit($text, $max, '');
    }

    /**
     * Legacy contract, proposal or template HTML as formatted content: cleaned with SafeHtml::document,
     * images from the old uploads folder copied across. Null when nothing readable is left.
     *
     * @return array{content: string, content_format: string}|null
     */
    private function documentHtml(?string $html, string $where): ?array
    {
        $clean = SafeHtml::document($this->localImages((string) $html, $where));
        if ($clean === '' || (trim(SafeHtml::text($clean)) === '' && ! str_contains($clean, '<img')) || strlen($clean) > AgreementMerge::HTML_MAX) {
            return null;
        }

        return ['content' => $clean, 'content_format' => 'html'];
    }

    private function plain(mixed $html): ?string
    {
        if ($html === null) {
            return null;
        }
        $text = preg_replace('/<br\s*\/?>|<\/p>/i', "\n", (string) $html) ?? '';

        return trim(html_entity_decode(strip_tags($text), ENT_QUOTES | ENT_HTML5));
    }

    private function cents(mixed $value, bool $signed = false): ?int
    {
        if ($value === null || $value === '' || ! is_numeric($value)) {
            return null;
        }
        $cents = (int) round(((float) $value) * 100);

        return $signed ? $cents : max(0, $cents);
    }

    /** A legacy date and time, as UTC. The legacy CRM stored its own local time (its default_timezone setting). */
    private function date(mixed $value): ?CarbonImmutable
    {
        $date = $this->local($value);

        // MySQL timestamps end in January 2038; one mistyped year must not stop the whole import.
        return $date === null || $date->year > 2037 ? null : $date->utc();
    }

    private function local(mixed $value): ?CarbonImmutable
    {
        // The legacy CRM saved an unreadable date as zeros or as the start of 1970 (1969-12-31 in local time).
        if (! is_string($value) || $value === '' || Str::startsWith($value, ['0000', '1969-12-31', '1970-01-01'])) {
            return null;
        }
        try {
            return CarbonImmutable::parse($value, self::TIMEZONE);
        } catch (\Throwable) {
            return null;
        }
    }

    private function day(mixed $value): ?string
    {
        return $this->local($value)?->toDateString();
    }

    private function address(mixed $street, mixed $city, mixed $state, mixed $zip): ?string
    {
        $line = trim(implode(' ', array_filter([trim((string) $state), trim((string) $zip)])));
        $text = implode("\n", array_filter([trim((string) $street), trim(implode(', ', array_filter([trim((string) $city), $line])))]));

        return $text === '' ? null : Str::limit($text, 1000, '');
    }

    private function country(mixed $id): ?string
    {
        if (! is_numeric($id) || (int) $id === 0 || ! $this->hasTable('countries')) {
            return null;
        }

        return $this->clip($this->legacy->table($this->prefix.'countries')->where('country_id', $id)->value('short_name'), 100);
    }
}
