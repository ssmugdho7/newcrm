# Tags

Staff can put short tags on customers, projects, tasks, estimates, invoices, credit notes, contracts, proposals and support tickets, then filter the list of those records by a tag. Leads have their own tags on the lead form ([leads](leads.md)).

## Who sees and changes tags

Tags are for staff only. Customers never see them, not in the portal and not by adding `?tag=` to a portal address (a customer's list ignores it).

A record's tags follow the record's own page:

| Record | See the tags | Change the tags |
| --- | --- | --- |
| Customer | Staff who can open the customer | Staff with **Manage customers** |
| Project | Staff who can open the project (members, or **Manage projects**) | **Manage projects** |
| Task | Staff who can open the task | Staff who can edit the task |
| Estimate, invoice, credit note | **View sales** | **Manage sales** |
| Contract, proposal | **View sales** | **Manage sales** |
| Ticket | Staff who can open the ticket | The same staff |

Administrators can do all of these. The "Any tag" filter on a list offers the tags already used on that kind of record: the sales list offers the tags of estimates, invoices and credit notes, and the contracts page those of contracts and proposals.

## Adding tags

Open the record, choose **Edit tags** in the Tags panel, and type the tags separated by commas. Tags used before on that kind of record are offered as buttons. Saving replaces the record's tags with the list you typed.

- At most 20 tags on a record, each up to 40 characters.
- Spaces at the ends are removed and repeated spaces become one.
- The same tag typed twice in different capitals is kept once, in the first spelling.

Select a tag on a record to see every record of that kind with the same tag. The filter matches the tag exactly, capitals included.

## Import

The legacy importer brings over tags from `tbltags` and `tbltaggables` (run alone with `--only=tags`). It runs after the records themselves, so a tag lands on the record that came from the same legacy record. A repeat run adds tags that are new in the old CRM and never removes a tag, so tags added in the new CRM stay.

- Tags on leads are imported with the lead, as before.
- A tag whose record was not imported is skipped and listed in the warnings.
- Tags on bookmarks are imported with the [link](links.md).
- Tags on records the new CRM has no place for (deals, project templates, purchase orders) are counted under "not imported".

The local copy of the old CRM from 5 December 2026 had 147 tags, used on 72 tasks, 13 estimates, 11 projects, 4 proposals and 2 invoices, plus 68 bookmarks, 17 leads and 3 other records.

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/v1/record-tags/record?record_type=&record_id=` | The record's tags and whether this person can change them. |
| `PUT /api/v1/record-tags/record` | Replaces the tags: `record_type`, `record_id`, `tags[]`. |
| `GET /api/v1/record-tags?record_type=` | Tags in use on that kind of record, with how often. `sales` and `agreements` cover the kinds those lists show. |

The lists that take `?tag=` are `/customers`, `/projects`, `/tasks`, `/sales/documents`, `/agreements` and `/support/tickets`.
