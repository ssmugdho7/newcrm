# Sales and finance

Changing anything here needs the **Manage sales and finance** grant (`sales.manage`), which administrators always hold; **See sales and finance** (`sales.view`) reads it. Customers only see their own published and void documents in the portal.

## Estimates and invoices

Staff pick a customer and save an estimate or invoice as a draft. Each line has a description, a quantity (up to two decimals, such as 2.5) and a USD unit price; the line amount is rounded to the cent. A draft can also carry an issue date, a due date ("valid until" on estimates), a discount (a fixed amount, or a percentage of the subtotal that is worked out again whenever the lines change, stored as `discount_percent_bp`), and either taxes on its lines or one tax rate for the whole document (0 to 50%, two decimals), never both. See [taxes and numbering](#taxes-and-numbering). The API calculates every amount in cents: subtotal, discount (never more than the subtotal), tax rounded half up on the discounted amount, and total. The editor shows a live preview with the same formula (`previewTotals` in `frontend/src/lib/sales.ts`). Draft edits use a revision check so two people can't overwrite each other.

A document also has a project, a reference number, a sale agent, a private admin note, a bill-to and a ship-to address (empty uses the customer's own billing address), terms, and up to 100 lines. A line can carry a long description, a unit, and be **optional**: an optional line the customer may leave out shows its price but counts only when **Count it in the total** is ticked. **Sales settings → Usual notes and terms** fills in the notes and terms of new documents, per kind.

**Sending** (from the button, which emails the chosen contacts, or **More → Mark as sent**) publishes the document: it sets the issue date to today if it was empty, and shows it in the customer portal and on its link. As in the legacy CRM, a sent document **can still be edited**; the customer sees the new version on the same link and the history keeps who changed it. These limits hold in the API:

- An estimate the customer accepted, or that became an invoice, is locked. Staff can take back an answer they recorded themselves; clearing a customer's signature is for administrators, with typed confirmation.
- An invoice's total can't go below what is already paid or credited, and a void document never changes.
- The project, sale agent, admin note and paused reminders are for the office only and can change at any time.

Drafts can move to Trash with typed confirmation. A published document can be voided, except an invoice that has payments: remove those first. **Copy** makes a new draft with the same lines, terms, custom fields and tags, dated today.

### Accepting an estimate

A sent estimate that hasn't expired can be accepted or declined on its link or in the portal (contacts with the Estimates right). Accepting takes a typed name and a drawn signature, kept with the time and IP address and printed on the PDF. The answer carries the `revision` the customer read, so nobody accepts an estimate that changed meanwhile: they get 409 and see the new one. Staff with `sales.manage` are told by notice. Staff can record an answer given by phone or on paper.

A published estimate can be **converted to an invoice** once. The new invoice is a draft with the same lines and terms, dated today, and links back to the estimate. Both documents link to each other. **More → Convert to project** starts a project with the customer, the title and the counted lines as its scope.

### The pages

**Estimates** (`/admin/estimates`), **Invoices** (`/admin/invoices`), **Credit notes** (`/admin/credit-notes`) and **Payments** (`/admin/payments`) follow the legacy pages in the new look: counters per status (and outstanding, past due and paid amounts on invoices), filters by status, year, sale agent, dates, total and tag with saved filters, sortable columns that can be hidden, a page size, a CSV export and printing, and deleting several drafts at once. `/admin/sales` redirects to the right one. The search takes a title, customer name, reference or number (`INV-000012`, `12`).

A document's page has its buttons on top (Edit, View as customer, PDF, Send to email, Send overdue notice, Payment, Convert to invoice, More) and tabs under it: Details, Attachments, Tasks, Notes, Reminders, and Emails and history. **Payments** lists every payment with a PDF receipt for each.

Each document has a History panel (created, published, emailed, payments, conversions and more), including the history imported from the old CRM. See [history](history.md).

## Payments

Staff record payments on published invoices: amount, date received (not in the future), method (bank transfer, card, check, cash, Square, other), an optional reference and an internal note customers never see. A payment can't exceed the balance due. The invoice keeps a running `paid_cents` that changes in the same database transaction as the payment, so the balance can't drift. Removing a payment soft-deletes it (kept for audit, not restorable from Trash) and recalculates the total.

Payment status is derived, not stored: **Paid** when nothing is owed, **Overdue** when the due date has passed, **Partly paid** or **Unpaid** otherwise. Customers see the status, balance and payment history (without internal notes) on their documents.

## Recurring invoices

An invoice can repeat every month, three months or year, with an optional end date. Publishing it schedules the next date from the issue date. The scheduled command `php artisan crm:recurring-invoices` (daily at 06:00 via the Laravel scheduler) creates a **draft** copy for each due invoice, keeping the original's payment terms, and moves the schedule forward in the same locked transaction, so reruns never double up. Staff review and publish each draft. "Stop repeating" ends the schedule.

Production needs the Laravel scheduler running: a cron entry calling `php artisan schedule:run` every minute.

## Expenses

Staff record expenses with a category, amount, date, vendor and notes, and can link one to a customer and project and mark it billable. Picking a project fills in its customer; a project from a different customer is rejected. Deleted expenses go to Trash and can be restored by an administrator.

- **The page** (`/admin/expenses`) follows the legacy one: the year's totals (all, billable, non billable, not invoiced, billed), then the table with its columns, filters, sorting, CSV export, bulk changes and row links. The total under the list follows the filters.
- **An expense's page** has its receipts and files, custom fields, the copies it made, tasks and reminders. **Convert to invoice** starts a draft invoice for a billable expense that has a customer and marks the expense as billed. While that invoice exists, the expense can't move to another customer or stop being billable.
- **Tax** is kept inside the total (`amount_cents`), with up to two named rates in `taxes`. **Payment method** and **Reference #** are the legacy fields; **Paid with** is the card or bank account in the books.
- **Repeating**: `php artisan crm:recurring-expenses` runs daily and adds the copies that are due, with a draft invoice for the customer if that was ticked.
- **Categories** (`/admin/expense-categories`, administrators): rename, add, order and remove. The key of a category never changes, so old expenses, reports and posting rules follow a new name. One that is in use can't be removed.
- **Import** (`/admin/expenses/import`): a CSV of up to 2,000 rows with Date, Amount and Name, and optionally category, vendor, customer, project, reference and more. **Check file** lists every row that would be skipped and why, without saving.
- Left out: the legacy bulk PDF export of expenses. The browser's **Print or save as PDF** prints the list or one expense.
- **Old records**: `php artisan crm:complete-legacy-records` (against a restored copy, dry run first) brings the own category, reference, payment method and tax that the import had left in the notes.

Access: reading needs `sales.view`, everything else `sales.manage`, categories an administrator. Run `php artisan test --filter=ExpenseWorkspaceTest` in `backend/`.

## Finance reports

`/admin/reports` shows one year at a time: invoiced (published invoices by issue date), collected (payments by date received), expenses, and net cash (collected minus expenses). A monthly chart compares collected and expenses, with a hover tooltip and a table view. Outstanding balances are grouped by how late they are, expenses by category, and the customers owing the most are listed.

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/sales/documents` | `kind`, `state`, `year`, `agent`, `issued_from/to`, `due_from/to`, `value_min/max`, `project`, `customer`, `tag`, `q`, `sort`, `dir`, `page`, `per_page` |
| GET | `/api/v1/sales/summary?kind=` | counters per status, and the money on invoices |
| GET | `/api/v1/sales/options?customer=&kind=` | what the form offers: team, projects, contacts, usual texts (`sales.manage`) |
| GET | `/api/v1/sales/documents/export`, `/api/v1/sales/payments/export` | CSV with the same filters |
| POST | `/api/v1/sales/documents/{id}/copy` | a new draft |
| POST | `/api/v1/sales/documents/{id}/answer` | staff record, take back or clear an estimate's answer |
| PATCH | `/api/v1/sales/documents/{id}/details` | project, sale agent, admin note, `reminders_paused` |
| GET | `/api/v1/sales/documents/{id}/tasks` | its tasks |
| POST | `/api/v1/public/documents/estimate/{id}/{hash}/answer`, `/api/v1/portal/documents/{id}/answer` | the customer accepts (name, signature) or declines |
| GET | `/api/v1/sales/payments`, `/api/v1/sales/payments/{id}/pdf` | every payment, and one receipt |
| PUT | `/api/v1/sales/settings/defaults` | usual notes and terms (administrators) |
| POST, PATCH | `/api/v1/sales/documents[/{id}]` | fields incl. `items[].taxes`, `items[].details`, `unit`, `optional`, `selected`, `terms`, `reference`, `project_id`, `sale_agent_id`, `issue_date`, `due_date`, `discount_cents` or `discount_percent_bp`, `tax_basis_points`, `recurrence`, `recurrence_ends_on`, `schedule` |
| GET, PUT, POST, PATCH | `/api/v1/sales/settings[/numbering\|/taxes[/{id}]]` | tax rates and numbering |
| POST | `/api/v1/sales/documents/{id}/transition` | `publish` or `void` |
| POST | `/api/v1/sales/documents/{id}/convert` | published estimate → draft invoice |
| POST | `/api/v1/sales/documents/{id}/stop-recurring` | needs `revision` |
| POST | `/api/v1/sales/documents/{id}/payments` | record a payment |
| DELETE | `/api/v1/sales/payments/{id}` | remove a payment |
| GET, POST, PATCH, DELETE | `/api/v1/expenses[/{id}]` | list filters: `category`, `state`, `year`, `from`, `to`, `method`, `paid_with`, `amount_from`, `amount_to`, `customer`, `project`, `parent`, `q`, with `sort`, `direction` and `per_page` |
| GET | `/api/v1/expenses/summary`, `/api/v1/expenses/export` | the totals of `?year=`; the list as CSV |
| POST | `/api/v1/expenses/bulk`, `/api/v1/expenses/import`, `/api/v1/expenses/{id}/invoice` | change or delete many, import rows, start a draft invoice |
| GET, POST, PATCH, DELETE | `/api/v1/expense-categories[/{id}]` | administrators change them |
| GET | `/api/v1/finance/summary?year=` | report data |
| GET | `/api/v1/finance/options` | customers and projects for the expense form |

## Taxes and numbering

**Sales settings** (`/admin/sales/settings`) holds the company details printed on PDFs, the tax rates and how new documents are numbered. Staff with **Manage sales** can see it; administrators change it.

- **Company details**: business name, address, phone, email, website, tax ID (EIN) and a logo (PNG or JPEG, up to 300 KB, stored in the database so the PDF can embed it). Empty fields are left off the PDF; with no name, the workspace name from Appearance is used. Saving without a new file keeps the logo; **Remove the logo** clears it. `POST /api/v1/sales/settings/company` (administrators, multipart with optional `logo` and `remove_logo`); the settings response includes `company`, with the logo as a data URI. Run `php artisan test --filter=CompanyProfileTest` in `backend/`.

- **Tax rates** have a name and a percentage with up to three decimals (8.875%). In the editor each line can carry up to three, such as state and county tax. Each tax applies to the lines that carry it, after the document discount, which is shared across lines in proportion to their amounts (the legacy "discount before tax"). Totals show one row per tax. A line keeps a copy of its taxes, so renaming, changing or archiving a rate never changes saved documents; archived rates are no longer offered on new lines.
- **Numbering** is set per kind: a prefix, the next number, the number of digits and a format: number (`INV-000123`), year and number (`INV-2026/000123`), number and year (`INV-000123-26`) or number, month and year (`INV-000123-12-26`). A document gets its number when it's created, including drafts, conversions and recurring copies, and keeps it. A number already in use, such as one imported from the old CRM, is skipped. Documents made before this change keep the number they showed.

API: `GET /api/v1/sales/settings` (`sales.manage`) returns `taxes` and `numbering`; `PUT /api/v1/sales/settings/numbering`, `POST /api/v1/sales/settings/taxes` and `PATCH /api/v1/sales/settings/taxes/{id}` are for administrators. A line's taxes are `items[].taxes`: a list of `{name, rate_milli}`, where `rate_milli` is the percentage in thousandths (8875 = 8.875%). Detail responses add `tax_breakdown`: `{name, rate_milli, cents}` rows. Run `php artisan test --filter=SalesTaxesAndNumberingTest` in `backend/`.

## PDF downloads

Every estimate, invoice and credit note has **Download PDF**: on the staff page (drafts too), in the customer portal for contacts who may see that kind, and on the sign-in free customer link. The API builds the PDF with dompdf in the legacy template's shape: the company logo (or business name in the brand colour) with its address, phone, email, website and tax ID, document type and number, bill-to (name, billing address, phone), dates and status, numbered lines with quantity, rate, amount and their taxes, subtotal, discount, one row per tax, total, paid and amount due, the payment schedule and the notes. A void document is stamped VOID. The file is named after the document, such as `invoice-inv-000123.pdf`.

The PDF is built only from escaped text; dompdf may not load remote files or run PHP, and its font cache lives in `storage/framework/cache/dompdf`. The server needs PHP's `dom` and `mbstring` extensions (Bluehost has both). A PNG logo also needs `gd`; without it the PDF prints the business name instead of failing. The browser **Print** button still works.

### PDF layout

**Sales settings → PDF layout** (legacy Settings → PDF) sets how every PDF looks: estimates, invoices, credit notes, [contracts and proposals](agreements.md#pdf-downloads) and project closeouts. Sales staff can see it; administrators change it.

- **Paper size**: US Letter (default), A4 or US Legal; **orientation** portrait or landscape.
- **Text size**: small, normal (default) or large.
- **Heading colour** for the line under the header and the table headings, as `#RRGGBB`; empty uses the brand colour from Appearance. Heading text turns white or dark, whichever reads better, and a light colour doesn't wash out the business name.
- **Show the status** (Unpaid, Paid, Signed…). Void and draft always show.
- **Number the pages** ("Page 1 of 2", on by default).
- **Footer**: up to 300 characters printed at the bottom of every page, such as a licence number.
- **Signature on contracts and proposals**: at the top, before the text (default, as on screen), or at the end.

Route: `PUT /api/v1/sales/settings/pdf-layout` (administrators) with `paper`, `orientation`, `font_size`, `heading_color` (nullable), `show_status`, `page_numbers`, `footer` (nullable) and `signing_record`. The settings response includes `pdf_layout`. Stored as JSON on the company profile (migration `2027_02_03_090000`); nothing to import, since the old CRM's PDF settings were per template.

Routes: `GET /api/v1/sales/documents/{id}/pdf` (`sales.manage`), `GET /api/v1/portal/documents/{id}/pdf` (the contact's own account and rights), `GET /api/v1/public/documents/{kind}/{id}/{hash}/pdf` (published or void documents, rate limited). The frontend streams them through `/document-pdf/…` so the session token stays on the server. Run `php artisan test --filter=SalesPdfTest` in `backend/`.

## Payment schedules

An estimate or invoice can be split into 2 to 12 instalments, such as a down payment, progress payments and a balance on completion. Each instalment has a label, either a **fixed amount** (for example a $2,500 down payment) or a **percentage**, and, optionally, a number of days after the issue date when it is due. Use 0 days for an amount due on the issue date ("due today"), and leave the days blank for a stage with no date, such as completion.

- **Fixed amounts** come off the top, in order. **Percentages** share what is left and must add up to exactly 100%. When every instalment is a fixed amount, they must add up to the total. Fixed amounts can't be more than the total.
- Percentage instalments are rounded down to the cent, and the last one takes the remainder, so the instalments always add up to the total.
- Payments cover instalments in order. Each instalment shows Paid, Partly paid, Unpaid or Overdue. A scheduled invoice is **Overdue** when an instalment whose date has passed isn't fully paid, instead of going by the invoice's own due date.
- A published invoice shows **Due now**: the unpaid part of instalments due by today. Without a schedule, the whole balance is due once the due date arrives. Staff, the portal, the public link and the PDF show it when it is less than the balance.
- Converting an estimate to an invoice, and recurring invoice drafts, keep the schedule. Credit notes have none.
- The overdue reminder email still goes by the invoice's due date. Set the due date to the last dated instalment if you want reminders.

The API field is `schedule`: a list of `{label, percent_bp | amount_cents, due_days}`, where `percent_bp` is in basis points (5000 = 50%). Responses add `due_date`, `amount_cents`, `fixed_cents`, `paid_cents` and `status` to each instalment, and `due_now_cents` to the invoice. Run `php artisan test --filter=PaymentScheduleTest` in `backend/`.

## Adjustment

An optional **adjustment** is added after tax, with either sign: a rounding fix, a one-off charge, or an amount taken off (enter it with a minus sign). It can't bring the total below zero. It shows as its own line on the document, the portal, the public link and the PDF, and it carries over when an estimate becomes an invoice. API field: `adjustment_cents` (signed). Legacy documents keep their adjustment on this line when imported.

## Online card payments (Square)

Customers can pay a published invoice by card on its sign-in free link (`/invoice/{id}/{hash}`) and in the portal (contacts with the Invoices right, on their own account). This replaces the legacy `smart_square_payments` module.

- **Amounts**: the whole balance, or, on an invoice with a payment schedule, the instalment due next when that is less than the balance. The server works out the amount; the browser only says which of the two.
- **How it works**: Square's Web Payments SDK shows the card fields in Square's own frame and returns a one-time token. The token goes to a Server Action, then to `POST …/payment`, which charges it with Square's Payments API (`reference_id` `invoice-{id}`, `autocomplete`). On `COMPLETED` the payment is recorded at once with method Square, the Square payment ID as reference, "Paid online: Visa ending 1111" as note and no staff recorder. Card numbers never reach the CRM.
- **No double charges**: one payment per invoice at a time (a cache lock), Square's idempotency key per attempt, and a unique `external_id` (Square's payment ID) so a retried request and the webhook record a payment only once. A payment that completes after the balance changed is still recorded in full, since the money was taken.
- **Webhook**: Square calls `POST /api/v1/public/webhooks/square` for `payment.created` and `payment.updated`. The request must carry a valid `x-square-hmacsha256-signature` (HMAC-SHA256 of the notification URL plus the raw body, with the subscription's signature key); anything else gets 403. A completed payment for our location with an `invoice-{id}` reference is recorded if it isn't already. This catches payments whose browser closed before the answer came back.
- **Alerts**: administrators and staff with Manage sales get a bell notification for each online payment. Staff see "Paid online by the customer" in the payments list.
- **Declines** show a plain reason (wrong details, ZIP mismatch, insufficient funds, expired) and record nothing. If Square is down, the customer is told their card was not charged.
- **Page security**: only `/invoice/*` and `/portal/documents/*` allow Square's script, frame and connections in their Content Security Policy.

**Turning it on** (all in the server's `.env`, never in a commit; until the first four are set, no card form shows):

| Setting | Value |
| --- | --- |
| `SQUARE_ENVIRONMENT` | `sandbox` to test with Square's test cards, `production` for real payments |
| `SQUARE_APPLICATION_ID`, `SQUARE_ACCESS_TOKEN` | From the app in the Square Developer Dashboard (Credentials, sandbox or production) |
| `SQUARE_LOCATION_ID` | Locations page of the same app |
| `SQUARE_WEBHOOK_URL` | `https://newcrm.justsmartchoice.com/api/v1/public/webhooks/square`, exactly as entered in Square |
| `SQUARE_WEBHOOK_SIGNATURE_KEY` | From the webhook subscription (events `payment.created`, `payment.updated`) |

Then run `php artisan config:cache`. Routes: `GET`/`POST /api/v1/public/documents/invoice/{id}/{hash}/payment` (public, 6 payments a minute), `GET`/`POST /api/v1/portal/documents/{id}/payment`, `POST /api/v1/public/webhooks/square`. Run `php artisan test --filter=OnlinePaymentTest` in `backend/` (Square is faked; no network).

## Calculators

**Calculators** (`/admin/calculators`, every staff member) work out materials for a job. In the estimate and invoice editor, the **Calculators** button under the lines opens the same calculators, and **Add as a line** adds the result as a new line. The line's description says what was measured, its quantity is the result, and its price is left for you to fill in. Everything is worked out in the browser; nothing is saved until the document is.

| Calculator | Takes | Gives |
| --- | --- | --- |
| Area | Length and width in ft, openings to subtract, waste % (10) | Square feet |
| Roofing | Footprint in sq ft, pitch as rise per 12 in (6), waste % (10) | Squares (100 sq ft of roof surface), and bundles at 3 per square |
| Concrete | Length and width in ft, thickness in inches (4), waste % (5) | Cubic yards, and 80 lb bags at 0.6 cu ft each |
| Paint | Room perimeter and wall height in ft, doors (21 sq ft each), windows (15 sq ft each), coats (2), coverage per gallon (350 sq ft) | Whole gallons, rounded up |
| Drywall | Area in sq ft, sheet length (4 ft wide), waste % (10) | Whole sheets, rounded up |

- Numbers can have commas and up to two decimals. A bad entry shows a message under its box, and no result appears until every box makes sense.
- A line holds a quantity from 0.01 to 100,000, so **Add as a line** is turned off for results outside that range.

## Price list

**Sales → Price list** (`/admin/sales/items`) keeps saved items, the legacy CRM's "Items". Each item has:
- a name;
- optional details;
- a price;
- an optional unit (Hour, Each, Sqft…);
- an optional group (Plumbing, Masonry & Concrete Work…).

Retiring an item takes it out of the picker without deleting it.

- In the estimate and invoice editor, **Add from price list** opens a search with a group filter. Each **Add** puts a new line on the document with quantity 1 and the item's price. The name, details and unit go into the line's own fields. A blank first line is replaced. The dialog stays open so several items can be added, up to the 100-line limit.
- Lines can be added at the top or the bottom, inserted below any line, and moved up or down. **Save to price list** on a line adds its text and price as a new price list item for next time.
- An item is copied into the document, never linked. Changing or deleting it later never changes an estimate or invoice that already used it.
- Deleting an item or a group asks for typed `DELETE`. A deleted group's items stay in the price list, with no group.
- **Import from a file** (`/admin/sales/items/import`, `sales.manage`) reads a spreadsheet saved as CSV, like the legacy CRM's item import. The first row names the columns. **Description** (or Item or Name) and **Rate** (or Price) are required. **Long description**, **Unit** and **Group** (or Category) are optional. Commas or semicolons both work, and prices may have `$` and thousands separators.
  - **Check file** shows how many items are new, how many would be updated, which groups would be created, and every skipped row with its reason: empty description, a bad price, or the same item twice in the file. **Import items** does it for real, in one transaction.
  - An item whose description matches one already in the price list (ignoring case) is either skipped (the default) or updated. An update sets the price, makes the item offered again, and changes details, unit or group only where the file fills them in.
  - Up to 2,000 rows and 2 MB per file. A template is at `/price-list-import-template.csv`. `POST /api/v1/sales/items/import` (`file`, `existing` = `skip` or `update`, `dry_run`).

Access:
- `sales.view` reads the price list.
- `sales.manage` adds, changes, retires and deletes items and groups. It's the same grant that writes estimates and invoices, so everyone who can use the picker can also keep the list up to date.

Routes:
- `GET /api/v1/sales/items` takes `?q=`, `?group=` (`0` for no group), `?status=active|inactive|all` and `per_page` (25 or 50), and returns `can_manage`.
- `POST /api/v1/sales/items`; `PATCH` and `DELETE /api/v1/sales/items/{id}`.
- `POST /api/v1/sales/items/groups`; `PATCH` and `DELETE /api/v1/sales/items/groups/{id}`.
- Tests: run `php artisan test --filter=SalesItemTest` in `backend/`.

**Import.** `php artisan crm:import-legacy --only=items` brings `tblitems_groups` and `tblitems` across:
- name;
- details, as plain text;
- unit, without a trailing dot;
- rate;
- group.

Legacy item taxes aren't copied; only 2 of the 255 items had one. Pick taxes on the document as usual. In the dry run against the 2026-12-05 export, all 21 groups and 255 items were imported.

## Account statements

A statement shows one customer's account for a period, like the legacy CRM's customer statement. Staff open **Statement** on a customer (`/admin/customers/{id}?tab=statement`); customers open **Account statement** on their Documents page (`/portal/statement`). The period defaults to this year so far.

| Who | What |
| --- | --- |
| Staff with `sales.view` (or `sales.manage`) | Any customer's statement. API: `GET /api/v1/customers/{id}/statement?from=&to=`. |
| Customer contacts with the Invoices right | Their own account's statement only. API: `GET /api/v1/portal/statement?from=&to=`. Other contacts get 403. |

- **Balance carried in** is everything invoiced before the period, less payments and credit notes before it.
- The lines are the period's invoices (amount owed), payments and credit notes (paid), by date, with a running balance. The last balance is the **balance due**.
- Only published invoices and credit notes count. Drafts, void documents, estimates and anything in Trash are left out. A credit note counts once, on its date, so applying it to an invoice is not counted a second time.
- **What is still open today** splits the unpaid balance by how late it is.
- Staff print it, download the PDF (`GET …/statement/pdf`) or email it with the PDF to chosen contacts, with a copy for others and a message (`POST …/statement/send`, `sales.manage`; wording "Account statement"). Customers print it. Statements are worked out from the records each time, so nothing is imported or stored. The range can be up to ten years.

## Completing imported documents

The import left some details of old estimates, invoices and credit notes behind. `php artisan crm:complete-legacy-sales --uploads=/path/to/uploads --dry-run` (then without `--dry-run`) adds them from the same restored **copy** of the old database: project, sale agent, reference, addresses, admin note, terms, the answer to an estimate with its signature, and each line's full long description, unit and optional mark. It only fills in what is empty here, only rewrites lines that still read exactly as they were imported, and never changes an amount, so it is safe on the live CRM and can be repeated. It lists the invoices whose overdue reminders were off in the old CRM, for a person to decide. Test: `CompleteLegacySalesTest`.

Run `php artisan test --filter=SalesWorkspaceTest` in `backend/` for the pages, answers, copies, payments and receipts.

## Still to port

Refunds through Square (refund in Square, then remove the payment here), saved cards, Apple Pay and Google Pay, and multiple currencies. Contracts and proposals are in [contracts and proposals](agreements.md), email is in [email](email.md), and legacy sales history comes over with `crm:import-legacy`. See [parity status](parity-status.md).

## Customer links

Every estimate and invoice has a secret link that opens it without signing in: `/invoice/{id}/{hash}` or `/estimate/{id}/{hash}` on the frontend, backed by `GET /api/v1/public/documents/{kind}/{id}/{hash}` (rate limited, 60 a minute). This is the same shape the legacy CRM used in its emails, and imported documents keep their legacy hash, so links customers already have keep working once the domain points here. Drafts never open, and a wrong hash answers 404. The public page shows the document, its status and recorded payments, but not internal notes, who recorded payments or repeat settings. Staff open it with **View as customer** on a sent document. Legacy proposal and contract links show a page that sends the customer to the portal.

Imported documents show their legacy number (for example INV-000123), and searching by that number finds them.

## Credit notes

A credit note is a sales document of kind `credit_note` (number `CN-…`). It has line items and totals like an invoice, but no due date and no repeating.

- Once it is published, staff with `sales.manage` can **apply** part or all of it to a published invoice of the same customer (`POST /api/v1/sales/documents/{credit}/apply-credit`, with `invoice_id` and `amount_cents`). The amount can't exceed the credit left or the invoice balance.
- Applying it records a payment on the invoice with method `credit` that points back to the credit note (`sales_payments.credit_note_id`). The credit note's `paid_cents` is the amount used, and `credit_left_cents` is what remains.
- Removing that payment from the invoice gives the amount back to the credit note. A credit note with any amount used can't be voided.
- The finance report doesn't count applied credit as money collected.
- Contacts with the **Invoices** right see credit notes in the portal. Credit notes have no public link.
