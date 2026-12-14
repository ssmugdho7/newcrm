# Accounting ledger

The **Accounting** pages (`/admin/accounting`) replace the legacy "Accounting Hub" module (Perfex `accounting` 1.4.5): a chart of accounts, a double-entry journal that invoices, credit notes, payments and expenses post to by themselves, manual journal entries and transfers, and the main reports.

In the legacy CRM the module was used only for its chart of accounts (153 accounts) and its automatic postings (318 rows, covering about half of the invoices, payments and expenses). Nobody used its journal entries, transfers, reconciliations, budgets, checks, bills, bank feeds, Plaid or QuickBooks export, so those are not rebuilt.

## Access and visibility

| Grant | What it opens |
| --- | --- |
| `accounting.view` | Chart of accounts with balances, the journal, reports and the settings page, read-only |
| `accounting.manage` | Adding and changing accounts, journal entries and transfers, posting settings and **Post everything again**. Includes `accounting.view` |

Administrators hold both. `sales.view` and `sales.manage` do **not** open the books. Customers never reach them (403). The legacy staff permissions on any `accounting_*` feature import as `accounting.view` (view) or `accounting.manage` (create, edit, delete).

## Chart of accounts

- Each account has a name (unique), an optional number (letters, digits, dots, dashes; unique), a type, an optional detail type, an optional main account (same type, one level), a description and an active flag.
- The 16 types are the legacy module's: they decide the report section and whether a debit raises the balance (assets and expenses) or lowers it (liabilities, equity and income). Detail types are the legacy list of 139 names.
- **Built-in accounts** (accounts receivable, sales, discounts given, sales tax payable, cash, uncategorised expense) are created the first time they are needed. Automatic posting falls back to them. They keep their type and stay active.
- An account that automatic posting uses can't be made inactive or deleted. An account with entries or sub-accounts can't be deleted (409): make it inactive instead. Inactive accounts can't take new journal lines but keep their history. Deleting asks for typed `DELETE`.

## Automatic posting

Each record has at most one journal entry, rewritten whenever the record is saved, and removed when it is voided, deleted or moved to Trash (restoring it posts it again). The rules are the legacy module's:

| Record | Debit | Credit |
| --- | --- | --- |
| Published invoice | Receivable (total); Discounts given (discount) | Sales (total − tax + discount); Sales tax payable (tax) |
| Published credit note | The invoice lines the other way round | |
| Customer payment | The account for its payment method (else "Where payments go") | Receivable |
| Expense | The account for its category (else "Expense account") | "Expenses paid from" |

- Drafts and estimates never post. Applying a credit note to an invoice moves nothing between accounts, so those "credit" payments don't post.
- The legacy module posted a credit note as cash against receivable; here it reverses the sale, which is the usual treatment. It had no credit notes posted.
- Vendor bills don't post: a bill that is paid is recorded as an expense, which posts.
- Entries carry the record's customer and link back to it. They can't be edited or deleted in the journal (409); change the record instead.

## Journal entries and transfers

- **Journal entry**: a date, optional number (otherwise `JE-00001` and up), memo and 2–50 lines. Each line takes a debit or a credit, not both, on an active account. Debits and credits must be equal.
- **Transfer**: from one account to another (different, active) for an amount. It posts as a two-line entry numbered `TR-00001` and up.
- Both can be edited and deleted (typed `DELETE`) by `accounting.manage`.

## Reports

All reports are worked out from the journal when opened, and print or save as PDF from the browser.

- **Profit and loss** for a date range: income, cost of sales, gross profit, expenses, net operating income, other income and other expenses, net income.
- **Balance sheet** as of a date: assets, liabilities and equity by type. Income and expenses close into equity: earlier financial years as retained earnings, this one as net income. A warning shows if it doesn't balance.
- **Trial balance** as of a date, with matching debit and credit totals.
- **General ledger** for a date range, one account or all: opening balance, each line with a running balance, closing balance. It returns at most 3,000 lines at a time and says so when there are more.
- **Basis**: accrual (as posted) or cash. Cash basis leaves out invoices and credit notes and counts each customer payment as sales income on the day it arrived. The legacy cash method instead counted a whole invoice once it was fully paid, on its invoice date. The general ledger always shows entries as posted.
- The default range is the current financial year to date.

## Settings

`/admin/accounting/settings`: the default report basis, the month the financial year starts, which kinds post automatically, the account for each posting role, and optional accounts per payment method and per expense category. Accounts must be of the right kind (for example, sales income must be an income account). Saving applies to records saved from then on; **Post everything again** re-posts every invoice, credit note, payment and expense with the current settings and leaves journal entries and transfers alone.

## Import

`crm:import-legacy --only=accounting` (part of a full run):

- `tblacc_accounts`: every account with its legacy number, type and detail type. Accounts stored as language keys get their English names. The legacy accounts for receivable, sales, discounts given, income tax payable (used for sales tax), cash and uncategorised expense become the built-in accounts. The Finance Setup Sync's payment methods (Cash, Zelle, ACH, Stripe, Cash App, "Venno", American Express), filed as income in the old CRM, come in as Bank accounts. Its expense categories (filed under an income detail type) keep no detail type. Matching is by legacy id, then built-in role, then name, so a repeat run updates them.
- `tbloptions` `acc_*`: the account for each posting role (`deposit_to` is the debit side, `payment_account` the credit side), which kinds convert automatically, the accounting method and the first month of the financial year. Expense categories are pointed at the imported expense account whose name fits (Materials and Supplies, Labor Costs, Subcontractor Costs…). Only settings not yet chosen here are filled, so changes made in the new CRM survive a re-run.
- `tblacc_account_history` is **not copied** (owner's choice, 2026-12-13): after any run that includes sales, expenses or accounting, every invoice, credit note, payment and expense is posted again with these rules. That covers the records the old module never posted.
- Journal entries, transfers, reconciliations, budgets, checks and bank-feed rules had no data (one placeholder bank rule) and are only counted if present.

## API

| Route | Grant |
| --- | --- |
| `GET /api/v1/accounting/accounts` | view; accounts with today's balance and `in_use`, plus types and groups |
| `POST /api/v1/accounting/accounts`, `PATCH|DELETE …/accounts/{id}` | manage |
| `GET /api/v1/accounting/entries?from&to&source&account&q`, `GET …/entries/{id}` | view |
| `POST /api/v1/accounting/entries` (`kind` journal or transfer), `PUT|DELETE …/entries/{id}` | manage; manual entries only |
| `GET /api/v1/accounting/reports/{profit-and-loss|balance-sheet|trial-balance|general-ledger}?from&to&basis&account` | view |
| `GET /api/v1/accounting/settings` | view |
| `PUT /api/v1/accounting/settings`, `POST /api/v1/accounting/rebuild` (6 a minute) | manage |

Tests: `backend/tests/Feature/AccountingTest.php`, the accounting case in `LegacyImportTest.php`, and the "adds accounts and a balanced journal entry" browser check.
