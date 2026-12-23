# Accounting ledger

The **Accounting** pages (`/admin/accounting`) replace the legacy "Accounting Hub" module (Perfex `accounting` 1.4.5): a chart of accounts, a double-entry journal that invoices, credit notes, payments and expenses post to by themselves, manual journal entries and transfers, and the main reports.

In the legacy CRM the module was used only for its chart of accounts (153 accounts) and its automatic postings (318 rows, covering about half of the invoices, payments and expenses). Nobody used its journal entries, transfers, reconciliations, budgets, checks, bills, bank feeds, Plaid or QuickBooks export. The owner asked for [checks](#checks), [reconciliation](#reconciliation), [budgets](#budgets) and the [QuickBooks export](#quickbooks-export) anyway (2026-12-14); they start empty. Bills are the purchasing module's [vendor bills](purchasing.md). [Bank feeds](#bank-feeds) were added at the owner's request (2026-12-22): uploaded statements work right away, and connecting a bank needs a Plaid account.

## Access and visibility

| Grant | What it opens |
| --- | --- |
| `accounting.view` | Chart of accounts with balances, the journal, bank feeds, checks, reconciliations, budgets, reports, QuickBooks exports and the settings page, read-only |
| `accounting.manage` | Adding and changing accounts, journal entries and transfers, writing and voiding checks, sorting bank transactions, uploading statements and choosing where a bank account goes, reconciling, budgets, posting settings and **Post everything again**. Includes `accounting.view` |

Administrators hold both, and only they can connect a bank, sign in to it again or disconnect it (403 for everyone else). `sales.view` and `sales.manage` do **not** open the books. Customers never reach them (403). The legacy staff permissions on any `accounting_*` feature import as `accounting.view` (view) or `accounting.manage` (create, edit, delete).

## Chart of accounts

- Each account has a name (unique), an optional number (letters, digits, dots, dashes; unique), a type, an optional detail type, an optional main account (same type, one level), a description and an active flag.
- The 16 types are the legacy module's: they decide the report section and whether a debit raises the balance (assets and expenses) or lowers it (liabilities, equity and income). Detail types are the legacy list of 139 names.
- **Built-in accounts** (accounts receivable, sales, discounts given, sales tax payable, cash, uncategorised expense) are created the first time they are needed. Automatic posting falls back to them. They keep their type and stay active.
- An account that automatic posting uses can't be made inactive or deleted. An account with entries, sub-accounts, checks or reconciliations can't be deleted (409): make it inactive instead. Deleting an account drops its budget amounts. Inactive accounts can't take new journal lines but keep their history. Deleting asks for typed `DELETE`.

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

## Checks

`/admin/accounting/checks`. A check is drawn on an active **Bank** account and pays one to 30 lines, each an active account (any but the bank itself) and an amount. Its total is the sum of the lines.

- **Number**: optional. Left blank, it is the bank account's highest check number plus one, starting at 1001. Numbers are unique per bank account (422).
- **Payee**: required. Picking one of the active vendors fills the payee and address; the vendor list shows to `accounting.manage` people writing checks (names and addresses only).
- **Posting**: each written check posts one entry (`Check 1001`, source `check`): a debit to each line's account and a credit to the bank for the total. The entry changes only through the check (409 in the journal). It is not one of the kinds that **Post everything again** rewrites.
- **Print**: the check page prints the check face (date, payee, amount in figures and words, memo, address for a window envelope) and a stub with the lines. Everything else on the page is hidden in print.
- **Void**: typed `DELETE`. The check stays listed as void with its number, and its entry is removed. A void check can't be changed (409).
- A check whose line cleared in a finished reconciliation can't be changed or voided (409) until that reconciliation is undone.

## Bank feeds

`/admin/accounting/bank` brings in what the bank and cards show, so each transaction can be tied to the books. Nothing is posted until a person confirms it.

**Where transactions come from**

- **Connect a bank** (administrators, through [Plaid](addons.md#services)). The person signs in to the bank on Plaid's own page, so the bank password never reaches the CRM, and the connection can only read. For each bank account found, `accounting.manage` people then choose the account in the books (Bank or Cash for bank accounts, Credit card for cards) and the first day to bring in. Accounts left without a choice bring in nothing. Plaid gives up to a year of history on a new connection. `crm:sync-bank-feeds` runs every four hours, and **Refresh** asks right away. Only posted US dollar transactions come in; pending ones wait until the bank posts them.
- **Upload a statement** (`accounting.manage`): a CSV file from the bank's website, up to 2 MB and 5,000 transactions, for a Bank, Cash or Credit card account that isn't connected. It needs a date, a description and an amount, or separate debit and credit columns. Summary lines above the headings (Bank of America) and files without headings (Wells Fargo) are read too. When no amount has a minus sign and a type column says debit or credit, that column decides the direction. For cards that show charges as positive amounts (American Express, Discover), choose that on the form. Lines without a date or amount are skipped and counted. Uploading the same file, or one that overlaps, adds only what is new.

**Sorting**, on the list or on the transaction's own page:

- **Match** ties it to an entry the books already have. An entry on the bank's own account (a check, a transfer) is matched without posting anything. A payment or expense that posted to a stand-in account ("Zelle", "Cash") also posts the move from that account to the real bank account, so the stand-in empties out. One deposit can match several payments, and a fee taken out goes on its own line with a minus.
- **Add** posts it to a chosen account, or split over up to 30. The account is remembered for the next transaction from that merchant.
- **Leave out** keeps a duplicate or a personal charge out of the books.
- What was matched and added must equal the bank's amount to the cent (422). An entry can be matched on one account only once (409).
- A match is suggested only when it is the one entry with that amount from 30 days before to 7 days after, or the check with that number (up to 180 days before). When two would fit, the row says so and a person picks. **Confirm all** takes the suggested matches on the page.
- **Undo** removes what was posted and puts the transaction back. It is refused (409) when that entry cleared in a finished reconciliation.

**When something changes later**

- If a matched payment, expense, check or entry is changed to another amount or account, voided or deleted, the transaction goes back to **To sort** with a note, and what it posted is removed.
- If the bank corrects or takes back a transaction that is already sorted, the books stay as they are and the row shows the bank's change. Undo applies it.
- If the bank asks for a new sign-in, administrators get a bell notice and the page shows **Sign in again**.
- **Disconnect** (typed `DELETE`) ends the connection at Plaid, which also ends its monthly charge. If Plaid doesn't confirm, the connection stays here so it can be tried again. Transactions already here stay. Connecting again, or moving from uploaded files to a connection, recognises transactions with the same date and amount instead of adding them twice.

Entries posted from here have source `bank` and link back to the transaction. They can't be edited in the journal (409), and **Post everything again** leaves them alone. An account used by a bank feed can't be deleted (409).

Plaid's access tokens are saved encrypted with `APP_KEY` and never sent to the browser. If `APP_KEY` is lost, the connections have to be ended in the Plaid dashboard.

## Reconciliation

`/admin/accounting/reconcile`, for active **Bank**, **Cash** and **Credit card** accounts.

1. Start with the statement's end date and ending balance (for a card, what the statement says is owed). It must be after the last finished statement of that account; only one can be in progress per account (409).
2. The page lists every line on the account up to that date that no earlier reconciliation cleared, as money in or out (charges and payments for a card). Tick what is on the statement. When the account has a bank feed, **Tick the N the bank feed shows** ticks every line already tied to a bank transaction. The opening balance is the last finished statement's ending balance.
3. **Finish** works only when the cleared balance equals the statement balance (422 otherwise). **Save for later** keeps the ticks.

- Each journal line remembers which reconciliation cleared it. A manual journal entry or check with a line in a finished reconciliation can't be changed or deleted (409).
- Invoices, payments and expenses can still change. When their record is saved again or **Post everything again** runs, a line that comes back on the same account with the same amount stays cleared. Otherwise the finished reconciliation shows a warning that what it cleared has changed, with the new cleared balance.
- **Undo** (typed `DELETE`) goes newest first per account (409 otherwise) and makes its lines uncleared again.

## Budgets

`/admin/accounting/budgets`. A budget has a name (unique per year) and covers one financial year, starting in the month chosen in settings. It holds twelve monthly amounts, zero or more, for any income or expense account (422 for other kinds).

- **Start from** last year's actual figures, month by month (on the default basis), or empty.
- **Edit amounts**: a grid of months per account, with **Spread evenly** to share a yearly figure across the twelve months. An account set to all zeros is dropped from the budget.
- **Year to date** shows budget, actual and the difference per account (green when income is over or spending is under); **Month by month** shows each month's actual against its plan. Actual figures come from the journal on the default basis (or `?basis=`), up to today.
- Deleting a budget (typed `DELETE`) leaves the books alone.

## QuickBooks export

On the Reports page, for the accountant. Account names are written "Main account:Sub-account", as QuickBooks expects; colons inside a name become dashes. Text that a spreadsheet would run as a formula (starting `=`, `+`, `@` or `-`) gets a leading quote.

| File | What it holds |
| --- | --- |
| Journal (`.iif`) | Every entry in the report's date range as a QuickBooks Desktop general journal transaction; debits positive, credits negative |
| Journal (`.csv`) | The same for QuickBooks Online's journal entry import: Journal No, Journal Date (MM/DD/YYYY), Account Name, Debits, Credits, Description, Name, Memo. Receivable and payable lines carry the customer's name, which QuickBooks requires; the customer must exist in QuickBooks |
| Chart of accounts (`.iif`) | Every account with its QuickBooks Desktop type and number, main accounts first; inactive ones hidden |
| Chart of accounts (`.csv`) | The same as a spreadsheet with QuickBooks Online type names |

One export holds at most 5,000 entries (422: export a shorter range). Exports are limited to 20 a minute. Entries without a number use `CRM-<id>`, so the lines of one entry stay together.

## Reports

All reports are worked out from the journal when opened, and print or save as PDF from the browser.

- **Profit and loss** for a date range: income, cost of sales, gross profit, expenses, net operating income, other income and other expenses, net income.
- **Balance sheet** as of a date: assets, liabilities and equity by type. Income and expenses close into equity: earlier financial years as retained earnings, this one as net income. A warning shows if it doesn't balance.
- **Trial balance** as of a date, with matching debit and credit totals.
- **General ledger** for a date range, one account or all: opening balance, each line with a running balance, closing balance. It returns at most 3,000 lines at a time and says so when there are more.
- **More reports** (`App\Support\Ledger\TableReports`): **Credit cards** (for each company card: owed before, charges, payments, owed now, each charge, and charges by category and vendor), **Expenses by vendor**, **Money in and out**, **Profit and loss by month** (at most 12 months), **Who owes us** and **Whom we owe** (by days late, as of a date), **Sales by customer** and **Sales tax**. Each has a CSV export.
- **Paid with** on an expense names the card or bank account that paid it (`expenses.paid_from_account_id`). The expense then posts against that account instead of the usual one, which is how it reaches the credit card report. Expenses can be filtered by it.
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
| `GET /api/v1/accounting/reports/{credit-cards|expenses-by-vendor|money-in-and-out|monthly-profit-and-loss|receivables-ageing|payables-ageing|sales-by-customer|sales-tax}?from&to&basis&account`, `GET …/{report}/csv` | view |
| `GET /api/v1/accounting/settings` | view |
| `PUT /api/v1/accounting/settings`, `POST /api/v1/accounting/rebuild` (6 a minute) | manage |
| `GET /api/v1/accounting/checks?account&status&q`, `GET …/checks/{id}` | view; with bank accounts and their next number, accounts and vendors |
| `POST /api/v1/accounting/checks`, `PUT …/checks/{id}`, `POST …/checks/{id}/void` | manage |
| `GET /api/v1/accounting/bank`, `GET …/bank/transactions?feed&view&q`, `GET …/bank/transactions/{id}?q` | view; the last one includes entries it could match |
| `POST /api/v1/accounting/bank/transactions/{id}/sort` (`matches`, `splits`, `note`), `POST …/{id}/exclude`, `POST …/{id}/undo`, `POST …/bank/transactions/confirm` (up to 25) | manage |
| `PATCH /api/v1/accounting/bank/feeds/{id}` (`ledger_account_id`, `start_date`), `POST …/bank/import` (`file`, `ledger_account_id`, `money_out`), `POST …/bank/connections/{id}/sync` (both 20 a minute) | manage |
| `POST /api/v1/accounting/bank/link` (10 a minute), `POST …/bank/link/finish` (20 a minute), `DELETE …/bank/connections/{id}` (`confirmation`) | administrators |
| `GET /api/v1/accounting/reconciliations?account`, `GET …/reconciliations/{id}` | view |
| `POST /api/v1/accounting/reconciliations`, `PATCH …/{id}` (statement date, balance, `cleared` line ids), `POST …/{id}/finish`, `DELETE …/{id}` (undo) | manage |
| `GET /api/v1/accounting/budgets`, `GET …/budgets/{id}?basis` | view |
| `POST /api/v1/accounting/budgets` (`name`, `year`, `fill`), `PATCH …/{id}` (`name`, `amounts` by account id), `DELETE …/{id}` | manage |
| `GET /api/v1/accounting/export/{journal-iif|journal-csv|accounts-iif|accounts-csv}?from&to` (20 a minute) | view |

Tests: `backend/tests/Feature/AccountingTest.php`, `AccountingExtrasTest.php` (checks, reconciliation, budgets, exports), `BankFeedTest.php` (a stand-in for Plaid, no real bank), the accounting case in `LegacyImportTest.php`, and the "adds accounts and a balanced journal entry" and "writes a check, reconciles the bank" and "a bank statement is uploaded" browser checks.
