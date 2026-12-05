# Sales and finance

Everything here needs the **Manage sales and finance** grant (`sales.manage`), which administrators always hold. Customers only see their own published and void documents in the portal.

## Estimates and invoices

Staff pick a customer and save an estimate or invoice as a draft. Each line has a description, a whole-number quantity and a USD unit price. A draft can also carry an issue date, a due date ("valid until" on estimates), a discount amount and a tax rate (0 to 50%, two decimals). The API calculates every amount in cents: subtotal, discount (never more than the subtotal), tax rounded half up on the discounted amount, and total. The editor shows a live preview with the same formula (`previewTotals` in `frontend/src/lib/sales.ts`). Draft edits use a revision check so two people can't overwrite each other.

Publishing freezes the amounts, sets the issue date to today if it was empty, and shows the document in the customer portal. Drafts can move to Trash with typed confirmation. A published document can be voided, except an invoice that has payments: remove those first.

A published estimate can be **converted to an invoice** once. The new invoice is a draft with the same lines and terms, dated today, and links back to the estimate. Both documents link to each other.

The staff list has views for estimates, invoices, awaiting payment, overdue, paid and drafts, plus search by title, customer name or number (`INV-000012`, `12`). Documents can be printed or saved as PDF from the browser; the print layout hides the app chrome.

## Payments

Staff record payments on published invoices: amount, date received (not in the future), method (bank transfer, card, check, cash, Square, other), an optional reference and an internal note customers never see. A payment can't exceed the balance due. The invoice keeps a running `paid_cents` that changes in the same database transaction as the payment, so the balance can't drift. Removing a payment soft-deletes it (kept for audit, not restorable from Trash) and recalculates the total.

Payment status is derived, not stored: **Paid** when nothing is owed, **Overdue** when the due date has passed, **Partly paid** or **Unpaid** otherwise. Customers see the status, balance and payment history (without internal notes) on their documents.

## Recurring invoices

An invoice can repeat every month, three months or year, with an optional end date. Publishing it schedules the next date from the issue date. The scheduled command `php artisan crm:recurring-invoices` (daily at 06:00 via the Laravel scheduler) creates a **draft** copy for each due invoice, keeping the original's payment terms, and moves the schedule forward in the same locked transaction, so reruns never double up. Staff review and publish each draft. "Stop repeating" ends the schedule.

Production needs the Laravel scheduler running: a cron entry calling `php artisan schedule:run` every minute.

## Expenses

Staff record expenses with a category, amount, date, vendor and notes, and can link one to a customer and project and mark it billable. Picking a project fills in its customer; a project from a different customer is rejected. The list filters by category, date range and text, and shows the total for the filter. Deleted expenses go to Trash and can be restored by an administrator.

## Finance reports

`/admin/reports` shows one year at a time: invoiced (published invoices by issue date), collected (payments by date received), expenses, and net cash (collected minus expenses). A monthly chart compares collected and expenses, with a hover tooltip and a table view. Outstanding balances are grouped by how late they are, expenses by category, and the customers owing the most are listed.

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/sales/documents` | `kind`, `status`, `payment=due\|overdue\|paid`, `q`, `page` |
| POST, PATCH | `/api/v1/sales/documents[/{id}]` | draft fields incl. `issue_date`, `due_date`, `discount_cents`, `tax_basis_points`, `recurrence`, `recurrence_ends_on`, `schedule` |
| POST | `/api/v1/sales/documents/{id}/transition` | `publish` or `void` |
| POST | `/api/v1/sales/documents/{id}/convert` | published estimate → draft invoice |
| POST | `/api/v1/sales/documents/{id}/stop-recurring` | needs `revision` |
| POST | `/api/v1/sales/documents/{id}/payments` | record a payment |
| DELETE | `/api/v1/sales/payments/{id}` | remove a payment |
| GET, POST, PATCH, DELETE | `/api/v1/expenses[/{id}]` | list filters: `category`, `from`, `to`, `customer`, `q` |
| GET | `/api/v1/finance/summary?year=` | report data |
| GET | `/api/v1/finance/options` | customers and projects for the expense form |

## Payment schedules

An estimate or invoice can be split into 2 to 12 instalments, such as a deposit, progress payments and a balance on completion. Each instalment has a label, a share of the total and, optionally, a number of days after the issue date when it is due. Leave the days blank for a stage with no date, such as completion. Shares must add up to exactly 100%.

- Amounts are worked out from the total. Each instalment is rounded down to the cent, and the last one takes the remainder, so they always add up to the total.
- Payments cover instalments in order. Each instalment shows Paid, Partly paid, Unpaid or Overdue. A scheduled invoice is **Overdue** when an instalment whose date has passed isn't fully paid, instead of going by the invoice's own due date.
- Converting an estimate to an invoice, and recurring invoice drafts, keep the schedule. Credit notes have none.
- Staff and the customer (portal and public link) both see the schedule under the line items.
- The overdue reminder email still goes by the invoice's due date. Set the due date to the last dated instalment if you want reminders.

The API field is `schedule`: a list of `{label, percent_bp, due_days}`, where `percent_bp` is in basis points (5000 = 50%). Responses add `due_date`, `amount_cents`, `paid_cents` and `status` to each instalment. Run `php artisan test --filter=PaymentScheduleTest` in `backend/`.

## Still to port

Online payment providers such as Square, multiple currencies, and PDF templates. Contracts and proposals are in [contracts and proposals](agreements.md), email is in [email](email.md), and legacy sales history comes over with `crm:import-legacy`. See [parity status](parity-status.md).

## Customer links

Every estimate and invoice has a secret link that opens it without signing in: `/invoice/{id}/{hash}` or `/estimate/{id}/{hash}` on the frontend, backed by `GET /api/v1/public/documents/{kind}/{id}/{hash}` (rate limited, 60 a minute). This is the same shape the legacy CRM used in its emails, and imported documents keep their legacy hash, so links customers already have keep working once the domain points here. Drafts never open, and a wrong hash answers 404. The public page shows the document, its status and recorded payments, but not internal notes, who recorded payments or repeat settings. Staff open it from **Customer link** on a published document. Legacy proposal and contract links show a page that sends the customer to the portal.

Imported documents show their legacy number (for example INV-000123), and searching by that number finds them.

## Credit notes

A credit note is a sales document of kind `credit_note` (number `CN-…`). It has line items and totals like an invoice, but no due date and no repeating.

- Once it is published, staff with `sales.manage` can **apply** part or all of it to a published invoice of the same customer (`POST /api/v1/sales/documents/{credit}/apply-credit`, with `invoice_id` and `amount_cents`). The amount can't exceed the credit left or the invoice balance.
- Applying it records a payment on the invoice with method `credit` that points back to the credit note (`sales_payments.credit_note_id`). The credit note's `paid_cents` is the amount used, and `credit_left_cents` is what remains.
- Removing that payment from the invoice gives the amount back to the credit note. A credit note with any amount used can't be voided.
- The finance report doesn't count applied credit as money collected.
- Contacts with the **Invoices** right see credit notes in the portal. Credit notes have no public link.
