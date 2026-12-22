# Leads

Leads keep the detail the legacy CRM stores (`tblleads`): name, email, phone, company, job title, website, street address, city, state, ZIP, country, description, estimated value in USD cents, tags, a public flag and the last contact time. Values carried over from legacy custom fields are kept as label and value pairs in `custom_fields` and shown read-only on the lead page.

## Statuses and sources

Statuses and sources are editable lists (`lead_statuses`, `lead_sources`), like the legacy `tblleads_status` and `tblleads_sources`. Each lead stores the stable `key` of its status and source, so renaming one never touches the leads. Administrators manage them at **Leads → Statuses** (`/admin/lead-settings`):

- Every status has a name, a colour and an outcome: open, won or lost.
- **Won** and **Lost** always exist and keep their outcome, because conversion marks a lead `won` and the overview counts it. They can be renamed.
- A status or source that any lead uses, including leads in Trash, can't be removed.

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
| Edit a lead's status or details, add notes (`PATCH /leads/{id}`, `POST /leads/{id}/notes`) | lead managers, its creator and its assignees |

A public lead is visible to all staff, as in the legacy CRM, but only its team can change it. Notes are kept per lead with their author and time and are not visible to customers.
