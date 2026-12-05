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

## API

All routes are under `/api/v1`, behind `auth:sanctum`, and listed in `AccessMatrixTest`.

- `GET|POST vendors`, `GET|PATCH|DELETE vendors/{vendor}`
- `POST vendors/{vendor}/files`, `GET|DELETE vendors/{vendor}/files/{file}`
- `GET|POST purchase-orders`, `GET purchase-orders/options`, `GET|PATCH|DELETE purchase-orders/{order}`
- `POST purchase-orders/{order}/transition` (`send`, `receive`, `cancel`), `POST purchase-orders/{order}/expense`

## Not ported yet

Vendor portal logins and application forms, subcontractor contracts and their templates, vendor quotes and bills, the purchasing item catalog, and emailing an order to the vendor. The legacy import counts these so nobody assumes they came across.
