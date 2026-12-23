# Leads

Leads keep the detail the legacy CRM stores (`tblleads`): name, email, phone, company, job title, website, street address, city, state, ZIP, country, description, estimated value in USD cents, tags, a public flag and the last contact time. Values carried over from legacy custom fields are kept as label and value pairs in `custom_fields` and shown read-only on the lead page.

## Statuses and sources

Statuses and sources are editable lists (`lead_statuses`, `lead_sources`), like the legacy `tblleads_status` and `tblleads_sources`. Each lead stores the stable `key` of its status and source, so renaming one never touches the leads. Administrators manage them at **Leads → Statuses** (`/admin/lead-settings`):

- Every status has a name, a colour and an outcome: open, won or lost.
- **Won** and **Lost** always exist and keep their outcome, because conversion marks a lead `won` and the overview counts it. They can be renamed.
- A status or source that any lead uses, including leads in Trash, can't be removed.

## The Leads page and a lead's page

Laid out like the legacy ones, evidence in [the legacy map](legacy-crm-map.md).

- **List**: a counter per status (lost with its share), then the legacy columns: #, name, company, email, phone, value, tags, assigned, status, source, last contact, created; custom fields can be added. The status saves from the row (`PATCH /leads/{id}`). Filters, shortcuts (mine, unassigned, no contact in 2 weeks, public, junk), export (`GET /leads/export`) and bulk changes (`POST /leads/bulk`) all use `App\Support\LeadList`, so they always speak of the same leads. **Board** shows a column per status with its total value.
- **Junk** (`junk_at`) takes a lead out of the lists and counters without a status of its own. A search by name still finds it.
- **Lead page**: one tab at a time (profile, proposals, tasks, files, reminders, notes, appointments, calls, activity). A note can record the contact time; its author, or a lead manager, can change or delete it (`PATCH|DELETE /lead-notes/{note}`). Staff can write a line into the history (`POST /leads/{lead}/activity`).
- **Conversion** can copy the notes and put the lead's own fields into the customer's or contact's fields (`copy_notes`, `fields`). Files and tasks are linked to the new customer.

`php artisan test --filter=LeadWorkspaceTest` covers the lists, counters, who may change what, junk, notes and conversion.

## History

The lead page has a History panel: who added the lead, each status change and conversion to a customer, plus the history imported from the old CRM. See [history](history.md).

## Assigned staff

A lead can have several people. Whoever may edit the lead changes them under **Assigned to** on its page (`PATCH /leads/{id}` with `assignee_ids`): the people added get a notification, and the history gets one line with the names. Someone who takes themselves off a lead they can no longer see goes back to the list.

## Access

| Action | Who |
| --- | --- |
| Read statuses and sources (`GET /api/v1/lead-catalog`) | all staff |
| Add, edit or remove statuses and sources | administrators |
| See a lead | lead managers (`leads.view_all`), its creator, its assignees, and every staff member when the lead is public |
| Edit a lead's status or details, add notes, files and history lines (`PATCH /leads/{id}`, `POST /leads/{id}/notes`) | lead managers, its creator and its assignees |

A public lead is visible to all staff, as in the legacy CRM, but only its team can change it. Notes are kept per lead with their author and time and are not visible to customers.
