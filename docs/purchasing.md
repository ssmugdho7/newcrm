# Subcontractors, suppliers and purchase orders

Replaces the legacy Smart Source Subcontractors, Subcontractors, Supplier and Purchasing Hub add-ons.

## Access

Everything here needs the **Manage purchasing** grant (`purchasing.manage`) or an administrator. Customers never see vendors, vendor documents or orders. Turning a received order into an expense also needs **Manage sales and finance**, because expenses live there.

## Vendors

`/admin/vendors` lists subcontractors and suppliers. Each has a type, company name, trade, contact, email, phone, website, licence number, insurance expiry date, address, notes and an active switch.

- A subcontractor with no insurance date shows "No insurance on file". Any vendor whose insurance has lapsed shows "Insurance expired", and one that lapses within 30 days shows "Insurance expires soon".
- Inactive vendors stay on old orders but can't get new ones.
- Documents (insurance certificates, W-9s, licences): PDF, image, Word or text, up to 3 MB from the browser. They are stored privately under `vendor-files/` and download through the signed-in session only. Deleting a document is permanent and asks for `DELETE`.
- Deleting a vendor moves it to Trash. A vendor with draft or ordered purchase orders can't be deleted until those are received or cancelled.

## Subcontractor applications

Subcontractors can apply at `/forms/subcontractor-application`, without signing in. Like web-to-lead forms, the page can be embedded on the company website (add `?embed=1` to drop the header).

- The form asks for the company name, trade, contact name, email and phone, and optionally the licence number, insurance expiry date, website, address, a note about their work and a certificate of insurance (PDF or image, up to 5 MB).
- Each application becomes an inactive subcontractor marked **Applied**, with the certificate in its documents. Administrators and staff with **Manage purchasing** get a bell alert. A second application from an email that is still waiting adds a note to the first one instead of a duplicate.
- The Vendors list shows how many applications are waiting and can filter to them. On the vendor's page, **Approve** makes them an active subcontractor and **Reject** keeps the record, inactive. Staff with **See purchasing** can read applications but not decide them.
- Spam protection: a hidden honeypot field, 5 tries a minute per visitor and 60 applications an hour in total.

The import marks legacy Smart Source subcontractors whose status reads pending, under review, new or applied as applications waiting for review (inactive), and keeps approved and rejected statuses.

## Vendor portal

Each active vendor can have a private portal link, `/vendor-portal/{id}/{40-character key}`, that works without an account. Staff with **Manage purchasing** use the **Vendor portal** panel on the vendor's page to **Create link**, **Email the portal link** to the vendor's address, copy it, or **Turn off** the portal (the link stops working; turning it on again makes a new one). Making a vendor inactive also stops the link.

- The vendor sees their ordered and received purchase orders (with each order's own link when it was emailed), their sent and signed subcontracts (with the signing link), their bills that aren't void with what is still to be paid, and the names of their documents on file. An insurance warning asks them for a current certificate.
- **Send a document** uploads a certificate of insurance, W-9, licence or other file (PDF, image or Word, up to 5 MB). With a certificate they can give its expiry date, which updates the vendor's insurance date. Administrators and staff with **Manage purchasing** get a bell alert.
- The page never shows internal notes, staff names, drafts, cancelled records or other vendors. Uploads are limited to 10 a minute.

The import keeps portal access on for legacy subcontractors whose portal was enabled. The old link can't be kept, so staff email the new link from the vendor's page.

## Purchase orders

`/admin/purchase-orders` lists orders with search (number, title, vendor) and a status filter. An order has a vendor, an optional project, a title, line items (whole quantities, unit price in cents), order and expected dates and notes. The server computes the total.

| Status | How it gets there | What can change |
| --- | --- | --- |
| Draft | Created | Everything; can be cancelled or deleted |
| Ordered | "Mark as ordered" (sets the order date if empty) | Can be received or cancelled |
| Received | "Mark as received" (with the received date, not in the future) | Can be recorded as an expense once |
| Cancelled | "Cancel order" | Can be deleted |

Every change sends the order's revision, so two people editing at once get "This changed" instead of overwriting each other. Orders that are past their expected date and not received show "Late".

"Record as expense" creates one expense for the order total: category Subcontractor for a subcontractor, Materials for a supplier, linked to the vendor, the project and the project's customer, optionally billable. The order then links to that expense, and it can't be recorded twice.

## Subcontracts

`/admin/vendor-contracts` (**Subcontracts** in the menu) replaces the legacy Smart Source contracts. Staff with **See purchasing** can read them, and **Manage purchasing** writes them.

- **Templates** (`/admin/vendor-contracts/templates`) hold reusable wording. When a contract is written from one, `{company_name}`, `{vendor_name}`, `{vendor_contact}`, `{vendor_trade}`, `{project_name}`, `{contract_value}`, `{start_date}`, `{end_date}` and `{today}` are filled in. The contract keeps its own copy, so editing or deleting a template never changes a contract.
- A contract has a vendor, an optional project, a title, the terms (plain text), a value and an optional term. It stays a **Draft** and can be edited until it's sent.
- **Send for signature** makes a private link, `/subcontract/{id}/{40-character key}`, and can email it to the vendor's address. **Withdraw to edit** takes it back to draft, and the old link stops working; sending again makes a new link.
- The subcontractor opens the link without signing in, reads the contract and signs it with a typed name and a drawn signature, or declines it, once. Whoever wrote the contract hears about it in the bell. The page never shows staff names or internal links.
- Staff **countersign** for the company with their own drawn signature, once, while the contract is waiting or after it is signed.
- **Cancel contract** (type `DELETE`) stops the link and keeps the contract as Cancelled. Drafts, declined and cancelled contracts that were never signed can be deleted (type `DELETE`). Signed contracts stay as a record.
- Every change sends the contract's revision, so two people editing at once get "This changed" instead of overwriting each other.
- The vendor's page lists its subcontracts and has a **New subcontract** button.

The import brings `tblsmartsource_subcontractor_templates` and `tblsmartsource_subcontractor_contracts` across, with drawn signatures when they are PNG images. Contracts in the legacy trash, or whose subcontractor wasn't imported, are skipped and reported. Signed, declined and cancelled statuses are kept; others become Draft or Waiting for signature. A legacy public token of 40 letters and digits is kept as the link key; otherwise a new key is made.

## Emailing an order to the vendor

A draft or ordered purchase order has a **Vendor copy** panel for staff with **Manage purchasing**.

- **Send by email** sends the order to the address entered (the vendor's email by default) with an optional message, such as delivery instructions. A draft becomes **Ordered**. Sending again keeps the same link.
- The email links to a private page, `/purchase-order/{id}/{40-character key}`, that works without signing in. It shows the company, the vendor, the project name, the order lines, total, dates and the message. It never shows internal notes, staff names or other records.
- The vendor types their name and presses **Confirm receipt**, once. The order shows who confirmed it and when, and whoever created the order hears about it in the bell.
- Staff can copy the **Vendor link** to share it another way. Cancelling the order ends the link.

The import keeps the legacy order's emailed address and time and whether the vendor confirmed receipt (with when and by whom). Legacy order links are not carried over: email the order again for a new link.

## Purchasing items

`/admin/purchasing-items` (**Purchasing items** in the menu) lists the materials and services the company buys: name, optional code, usual cost, unit, category, usual vendor and a description. Staff with **See purchasing** can read it, and **Manage purchasing** adds, edits, retires (untick **Offered on new orders**) and deletes items (type `DELETE`). The list can be searched and filtered by category, and shows offered, retired or all items.

On the purchase order form, **Saved item** and **Add saved item** add a line with the item's name and unit and its usual cost. The line is a copy, so it can be changed on the order, and later price changes or deleting the item never alter existing orders. Only offered items appear there.

The import reads `tblpurchasing_hub_items`: code (or SKU), name, description, category and sub-category, unit, purchase price and whether it is active. The sales rate and taxes stay with the sales price list.

## Vendor quotes

`/admin/vendor-quotes` (**Vendor quotes** in the menu) keeps the prices subcontractors and suppliers give you. Staff with **See purchasing** can read them, and **Manage purchasing** writes them.

- A quote has a vendor, an optional project, their quote number, what it is for, the amount, the quote date and an optional "good until" date. A received quote past that date shows **Expired**.
- A received quote can be edited, **accepted** or **declined**. **Reopen** takes an accepted or declined quote back to received, until it becomes an order.
- **Turn into an order** makes one draft purchase order from an accepted quote (one line at the quoted amount) and opens it. It works once, and only while the vendor is active.
- **Delete** (type `DELETE`) moves a quote to Trash. An order made from it stays.

## Vendor bills

`/admin/vendor-bills` (**Vendor bills** in the menu) shows what the company owes. The top of the page shows the total still owed and the overdue part; the list can show bills still owed, overdue, unpaid, partly paid, paid or void.

- A bill has a vendor, their bill number, what it is for, the amount, the bill date and an optional due date (not before the bill date). It can point at one of that vendor's ordered or received purchase orders, which fills in the project, title and total. **Add vendor bill** on an order opens the form that way.
- **Record a payment** adds an amount (up to the balance), the date paid (not in the future), how it was paid and a reference such as a check number. The bill becomes partly paid, then paid. A payment can be removed (type `DELETE`), which puts the balance back.
- A bill with no payments and no expense can be edited, **voided** (and reopened), or deleted (type `DELETE`, moves to Trash).
- **Record as expense** books the bill amount as one job cost on its project, once, for staff who also have **Manage sales and finance**. If its purchase order was already booked, the bill can't be, and an order can't be booked once a bill for it is, so a cost is never counted twice.
- A vendor's page shows what is still owed to them, with their bills and quotes. A vendor with bills still owed can't be removed.

The import brings `tblpurchasing_hub_quotes` and `tblpurchasing_hub_bills` across. Line items from `tblpurchasing_hub_document_items` are kept as text in the notes. A legacy paid amount becomes one payment dated when it was paid, and a void or cancelled bill with nothing paid stays void. The project is linked when the legacy project name matches exactly one project. Rows whose vendor wasn't imported are skipped and reported.

## Subcontractors on projects

A project page shows a **Subcontractors** panel to staff with **See purchasing** who can see that project. It lists each subcontractor or supplier on the job with their trade and scope, and links to the vendor. Staff with **Manage purchasing** add one or more active vendors at once (each once per project, all with the trade and scope typed), change the trade and scope, or remove the vendor (type `DELETE`); removing the link keeps the vendor's orders and contracts. Adding and removing are written to the project's activity. The vendor's page lists its projects.

The import reads `smartsource_subcontractor_project_links` and keeps each link's trade and scope. Links whose project or subcontractor wasn't imported are skipped.

## API

All routes are under `/api/v1`, behind `auth:sanctum`, and listed in `AccessMatrixTest`.

- `GET|POST vendors` (`application=pending|approved|rejected` filter), `GET|PATCH|DELETE vendors/{vendor}`, `POST vendors/{vendor}/application` (`approve`, `reject`), `POST vendors/{vendor}/portal` (`enable`, `disable`, `email`)
- `POST vendors/{vendor}/files`, `GET|DELETE vendors/{vendor}/files/{file}`
- `GET|POST purchase-orders`, `GET purchase-orders/options`, `GET|PATCH|DELETE purchase-orders/{order}`
- `POST purchase-orders/{order}/transition` (`send`, `receive`, `cancel`), `POST purchase-orders/{order}/expense`, `POST purchase-orders/{order}/email` (20 a minute)
- `GET|POST vendor-contracts`, `GET vendor-contracts/options`, `GET|PATCH|DELETE vendor-contracts/{contract}`, `POST vendor-contracts/{contract}/transition` (`send`, `withdraw`, `cancel`), `POST vendor-contracts/{contract}/countersign`
- `GET|POST purchasing-items`, `PATCH|DELETE purchasing-items/{item}`
- `GET|POST vendor-quotes`, `GET|PATCH|DELETE vendor-quotes/{quote}`, `POST vendor-quotes/{quote}/transition` (`accept`, `decline`, `reopen`), `POST vendor-quotes/{quote}/order`
- `GET|POST vendor-bills`, `GET vendor-bills/options`, `GET|PATCH|DELETE vendor-bills/{bill}`, `POST vendor-bills/{bill}/transition` (`void`, `reopen`), `POST vendor-bills/{bill}/payments`, `DELETE vendor-bills/{bill}/payments/{payment}`, `POST vendor-bills/{bill}/expense`
- `GET|POST projects/{project}/vendors`, `PATCH|DELETE projects/{project}/vendors/{link}`
- `GET|POST vendor-contract-templates`, `PATCH|DELETE vendor-contract-templates/{template}`
- Public, no sign-in: `GET public/vendor-contracts/{contract}/{key}` (60 a minute) and `POST public/vendor-contracts/{contract}/{key}/answer` (10 a minute); `GET|POST public/vendor-application`; `GET public/vendor-portal/{vendor}/{key}` (60 a minute) and `POST public/vendor-portal/{vendor}/{key}/files` (10 a minute); `GET public/purchase-orders/{order}/{key}` (60 a minute) and `POST public/purchase-orders/{order}/{key}/confirm` (10 a minute)

## Not ported yet

Vendor portal accounts with passwords: the portal works by private link instead.
