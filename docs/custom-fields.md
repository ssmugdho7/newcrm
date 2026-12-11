# Custom fields

Extra details staff keep on a record, such as a parcel number on a project or the sales agent on a contract. They show under **More details** on the record. They replace the legacy `tblcustomfields` and `tblcustomfieldsvalues`.

Custom fields exist on customers, contacts, projects, tasks, estimates, invoices, credit notes, contracts, proposals and staff. Leads keep their imported values in the lead's own details (`leads.custom_fields`), as before.

## Setting them up

**Custom fields** (`/admin/custom-fields`) is for administrators. They add a field, rename it, change its order or choices, and hide it. Hiding keeps what is filled in. There is no delete. The kind of record and the kind of field can't change after the field is created.

Kinds: short text, long text, number, date, pick one, pick several, and link. Web addresses in a value open in a new tab; only `http` and `https` addresses become links.

- **Customers see it** shows the field in the portal, read-only, when it is filled in. It is available on projects, estimates, invoices, credit notes, contracts and proposals, which have a portal page. It covers values that are already filled in. Custom fields never show on public links or PDFs.
- **Sensitive** hides the value until someone presses **Show**. Each look is saved in `custom_field_reveals`. A sensitive field can't be shown to customers.

## Who can see and change values

The API (`CustomFieldRecord`) applies the same rule as the record's own page.

| Record | See | Change |
| --- | --- | --- |
| Customer | `customers.manage`, or a grant that picks customers | `customers.manage` |
| Contact | `customers.manage` | `customers.manage` |
| Project | anyone who can open the project | `projects.manage` |
| Task | anyone who can open the task | `projects.manage`, or the creator of a standalone to-do |
| Estimate, invoice, credit note, contract, proposal | `sales.view` | `sales.manage` |
| Staff | `hr.manage` | `hr.manage` |

Once a document is past draft, the fields its customer sees can't change. Staff-only fields still can.

Customers read their own account's records only, with the portal right for that kind, and never a draft.

Values are encrypted with `APP_KEY`, because some fields hold bank and personal details. They can't be searched in the database.

Checks: numbers and dates must be valid, choices must be on the list, short text holds 2,000 characters and long text 20,000. A value that isn't being changed is always accepted, so an old choice that left the list stays. Only changed fields are sent, so two people editing different fields don't undo each other.

## API

- `GET /api/v1/custom-fields`, `POST`, `PATCH /{field}`: definitions, administrators only.
- `GET /api/v1/custom-field-values?record_type&record_id` and `PUT` with `values` (field id to value; an empty value clears it).
- `POST /api/v1/custom-fields/{field}/reveal` with `record_id`: one sensitive value, recorded, 20 a minute.
- `GET /api/v1/portal/custom-fields?record_type&record_id`: what the customer may see.

## Import

The `customfields` step reads every filled-in value except those on leads. It needs the records themselves to be imported first. Run it alone with `--only=customfields`.

- Only fields with at least one value come across, with their name, kind, choices and order. The portal flag carries over for records with a portal page; a field shown on another kind of record (the customer's birthday, for example) becomes staff-only and is listed.
- HTML turns into text with its line breaks, and links keep their label and address.
- Fields named for bank details, a card holder or a card expiry become sensitive. Fields named for card numbers or security codes (CVV) are never imported, and are listed if any hold a value.
- On projects, "Scope of Work" and "Permit needed" are skipped here because they fill the project's own [scope of work](project-delivery.md) and permit checkbox.
- The report lists every value it can't place, by field and legacy record, never the value itself. These belong to records that were deleted in the legacy CRM or weren't imported, such as estimates with no customer, or to the company record.
- A repeat import updates values and adds new ones. It overwrites a value edited here with the legacy one, like the other steps, but leaves field names, order, hiding and the customer and sensitive settings as the administrator left them.
