# Importing the legacy CRM

`php artisan crm:import-legacy` copies the legacy CRM into the new schema. It reads a **restored copy** of the legacy database (and optionally a copy of its `uploads` folder). It never connects to, writes to or changes the live legacy CRM.

## What the owner exports

1. A full SQL dump of the legacy CRM database (phpMyAdmin → Export, or `mysqldump --default-character-set=utf8mb4 --single-transaction`). Export only; don't change anything there. Without `utf8mb4`, MySQL 5.7's `mysqldump` turns emoji and other 4-byte characters into `?`.
2. A copy (zip) of the legacy CRM's `uploads` folder, for file attachments (see the table for the folders read). Add the contents of `modules/prchat/uploads` to it as a `prchat` folder for [team chat](team-chat.md#import) files.

Restore the dump into a separate, private MySQL database that the new API can reach (for a rehearsal, a local MySQL). Unzip the uploads somewhere private on the same machine, outside any web root.

## Running it

Set the copy's connection in the server `.env` (never the live legacy database):

```
LEGACY_DB_HOST=127.0.0.1
LEGACY_DB_DATABASE=legacy_copy
LEGACY_DB_USERNAME=...
LEGACY_DB_PASSWORD=...
```

```sh
php artisan crm:import-legacy --uploads=/path/to/uploads-copy --dry-run   # report only, saves nothing
php artisan crm:import-legacy --uploads=/path/to/uploads-copy             # import
php artisan crm:import-legacy --only=sales --only=files                   # repeat one area
php artisan crm:import-legacy --uploads=/path/to/uploads-copy --media=/path/to/media-copy --old-host=<old CRM host> --only=links
```

`--media` is a read-only copy of the legacy `media/` folder (its file manager), and `--old-host` is the legacy CRM's host name. With `--old-host`, the import ends by moving imported text off the old address (see [links to the old CRM](#links-to-the-old-crm)).

The command prints a table of rows read, created, updated and skipped per legacy table, then every skipped record with the reason. It refuses to run when the legacy connection is the application's own database. Everything happens in one transaction: if any step fails, nothing is saved.

**The real import is finished.** The switch-over was on 2026-12-21 and the team works in the new CRM, so don't run it again there. In production the command refuses a repeat unless `--overwrite-live-changes` is given, because it puts the legacy values back over what staff changed since. A `--dry-run` still works.

A repeat run makes no duplicates. Each imported record is listed in `legacy_records` (legacy table and ID → new table and ID), so a repeat run updates the same records instead of creating duplicates. That allowed one run for the rehearsal and another at the switch-over.

## What comes across

| Legacy | New CRM | Notes |
| --- | --- | --- |
| `tblstaff`, `tblstaff_permissions` | staff users and grants | `admin = 1` becomes an administrator. Inactive staff are imported disabled. Legacy create, edit and delete rights map to the matching grant; a global "view" right on invoices, estimates, payments, expenses or credit notes becomes `sales.view` (see-only), dropped when they also have `sales.manage`; "view own" rights need no grant. |
| `tblclients` | customer accounts | Company (or the primary contact's name), phone, billing and shipping addresses, link to the converted lead. |
| `tblcustomers_groups`, `tblcustomer_groups`, `tblcustomer_admins` | customer groups and account managers | Same-named groups merge. Memberships and managers whose customer or staff member wasn't imported are skipped. See [account managers and groups](customer-accounts.md#account-managers-and-groups). |
| `tbloptions` `allow_registration` | [customer sign-up](customer-accounts.md#online-sign-up) | When the old CRM let customers register (`1`), the **Customer sign-up** add-on is installed and the report says so. It is only turned on once: if an administrator uninstalls it later, a new import leaves it off. |
| `tblcontacts`, `tblcontact_permissions` | customer contacts | Each contact keeps its own portal rights (invoices, estimates, contracts, proposals, support, projects). Inactive contacts can't sign in. |
| `tblleads_status`, `tblleads_sources` | lead statuses and sources | Matched by name, otherwise added. |
| `tblweb_to_lead` | [lead forms](lead-forms.md) | Name, status, source, assignee, button text, thank-you message, duplicate rule and the standard fields. The form key is kept, so a link of the form `/forms/wtl/{key}` works on the new site. Custom fields in a form are dropped. |
| `tblcustomfields`, `tblcustomfieldsvalues` | [custom fields](custom-fields.md#import) | Every filled-in value on customers, contacts, projects, tasks, estimates, invoices, contracts, proposals and staff. Values that can't be placed are listed. Run alone with `--only=customfields`. |
| `tbltags`, `tbltaggables` | [tags](tags.md#import) | Tags on customers, projects, tasks, estimates, invoices, credit notes, contracts, proposals and tickets. Lead tags come in with the lead and bookmark tags with the link. Tags on deals, project templates and purchase orders are counted as not imported. Run alone with `--only=tags`. |
| `tblacc_accounts`, `tbloptions` (`acc_*`) | [accounting ledger](accounting.md#import) | The chart of accounts with English names, numbers, types and detail types, and the automatic posting settings (only those not chosen here yet). The legacy postings are not copied: every invoice, credit note, payment and expense is posted again after any run that includes sales, expenses or accounting. Run alone with `--only=accounting`. |
| `tblsccc_calls`, `tblsccc_recordings`, `tblsccc_dispositions`, `tblsccc_greetings`, staff field `staff_twilio_phone_number`, `tbllead_manager_conversation` | [phone](phone.md#import-from-the-old-crm) | Calls with results and notes, recordings (copied from Twilio when the keys are set), call results and greeting (only while Phone settings are untouched), staff direct lines, and texts sent from lead pages. Run alone with `--only=phone`. |
| `tblscdr_tasks`, `media/Alarms/*.mp3` | [daily alarms](scheduling-and-follow-up.md#daily-alarms) | Daily and weekly task alarms with their time, weekdays (Sunday = 0 in the old CRM), time zone, instructions, email choice and spoken sound clip (from the `--media` copy). Every-15-days, interval and monthly alarms are listed in the report. Run alone with `--only=alarms`. |
| `tbltelegram_info`, `tbloptions` `telegram_*` | [Telegram alerts](telegram.md) | The one chat the old CRM sent notices to, as "Old CRM chat", and which notices were on (new leads, invoices, payments, tickets). Only while Telegram alerts haven't been saved by hand. The bot token is not copied: put it in the server `.env` as `TELEGRAM_BOT_TOKEN`. Run alone with `--only=telegram`. |
| `tblsolar_*` tables (analyses, monthly production, proposals, comments, equipment, utilities, contract templates, contracts, initials), `tbloptions` `solar_pro_*` | [Solar](solar.md) | Settings (only while Solar settings haven't been saved by hand), equipment, utilities, analyses with their months, proposals with comments and answers (tokens kept, so old links work), templates as "Solar: …" contract templates and the contracts (signed ones keep their signature and initials). The Google keys are not copied: put `GOOGLE_SOLAR_API_KEY` in the server `.env`. Run alone with `--only=solar`. |
| `tbllead_activity_log`, `tblsales_activity` | [history](history.md#import) | Lead, estimate and invoice history in plain sentences, with the original date and who did it. Run alone with `--only=history`. |
| `tblviews_tracking` (invoices, estimates, proposals, contracts) | [opened by the customer](history.md#opened-by-the-customer) | When customers opened each document. The visitor's address is not copied. Views of records that weren't imported are skipped and listed. Run alone with `--only=views`. |
| `tblsc_staff_active_time`, `tblsc_staff_idle_logs` | [active time](team-and-payroll.md#active-time) | Active seconds and the number of idle alerts per person and day. Addresses and devices are not copied. A repeat run never lowers a day's totals. Run alone with `--only=activity`. |
| `tblleads`, `tblnotes`, tags, custom fields | leads, lead notes | Primary and additional assignees, value, public flag, address, description, tags and custom field values. Lost or junk leads become Lost. |
| `tblprojects`, `tblproject_members`, `tblmilestones` | projects, members, milestones | Not started → Planning; In progress and On hold → In progress; Finished and Cancelled → Completed. Statuses staff added (`tblsi_custom_status`) go by their name: completed or cancelled → Completed; not started, drawings, estimate, contract or permit stages → Planning; the rest → In progress. The legacy CRM renamed its five built-in statuses at some point, so those follow their original meaning. |
| `tbltasks`, `tbltask_assigned` | tasks | Awaiting feedback and Testing → Review. Project tasks keep their project. Tasks linked to a customer, lead, invoice, estimate, contract, proposal, ticket or expense (or to nothing) become [standalone to-dos](project-delivery.md#standalone-to-dos), linked to that customer or lead; the description notes which legacy record the task was about. A task whose project wasn't imported is listed as skipped. |
| `tbldepartments`, `tblstaff_departments` | [support departments](support-tickets.md#departments) | Name, email, hidden from customers, and members who were imported. |
| `tbltickets_predefined_replies` | [saved replies](support-tickets.md#saved-replies) | Name and text. The HTML is turned into plain text that keeps paragraphs, bullets and link addresses. Run it alone with `--only=replies`. |
| `tblitems_groups`, `tblitems` | [price list](sales-documents.md#price-list) | Groups, and items with name, details (plain text), unit, rate and group. Item taxes aren't copied. Run it alone with `--only=items`. |
| `tblknowledge_base_groups`, `tblknowledge_base`, `tblviews_tracking` | [knowledge base](knowledge-base.md) | Groups with color, order and shown/hidden. Articles keep their slug, so the legacy `/knowledge-base/article/{slug}` links keep working. They also keep their group, order, published and staff-only flags, creation date and view count. HTML is cleaned to the allowed tags. An article whose group is missing is listed as skipped. Run it alone with `--only=knowledge`. |
| `tblannouncements`, `tbldismissed_announcements` | [announcements](announcements.md) | Title, message (cleaned to the allowed tags), audience (staff, customers), whether to show the author, the author's name and the date. Repeated dismissals collapse to one per person. A dismissal by someone who wasn't imported is counted as skipped. Run it alone with `--only=announcements` after staff and contacts. |
| `tbltickets`, `tblticket_replies`, `tblticket_attachments` | support tickets, replies and attachments | Answered → Awaiting customer; Closed → Closed; others Open. Priority maps to Low, Normal, High or Urgent. Attachments are copied privately from `uploads/ticket_attachments/`. |
| `tblestimates`, `tblinvoices`, `tblitemable`, `tblinvoicepaymentrecords` | estimates, invoices, payments | Totals, tax and discount are copied exactly. The legacy number is kept as customers saw it, with its prefix, padding and number format (for example INV-000123 or EST-2024/000007), and so is the public link hash. Quantities with up to two decimals come across as they are; a quantity with more becomes one line with its exact amount and the original quantity in the description. Line taxes (`tblitem_tax`) stay on their lines, and the legacy tax total is kept exactly. Cancelled invoices are void. |
| `tbltaxes`, `tbloptions` | [tax rates and numbering](sales-documents.md#taxes-and-numbering) | Tax rates become the list staff pick from. The invoice, estimate and credit note prefixes, next numbers, padding and formats carry on, so new documents continue the legacy sequence. The company name, invoice address, phone, VAT/tax number and logo (`uploads/company/`) fill the [company details](sales-documents.md#taxes-and-numbering) on PDFs; details already entered in the new CRM are kept on a re-run. |
| `tblchatgroups`, `tblchatgroupmembers`, `tblchatmessages`, `tblchatgroupmessages` | [team chat](team-chat.md#import) | One conversation per pair of people, plus the groups. Existing messages are never rewritten. |
| `tblproject_files` | [site photos](field-records.md) and project files | Read from `uploads/projects/{id}/`. JPEG, PNG and WebP pictures go to the project's photo gallery; PDFs, videos and other files to its Files list. Files shared with the customer stay shared, the rest stay staff-only. A picture's caption is what staff wrote, or its file name unless that is just a camera name. Runs with `--only=files`. |
| `tbltask_comments`, `tbltask_checklist_items`, `tbltaskstimers` | task comments, checklists and time | Author, date and text. Attachments are named in the comment; the files themselves come with `tblfiles`. Long checklist items are kept whole. A timer that ran more than 16 hours counts as 16, as here, with the original hours in its note and in the report. Timers that are still running are skipped. Run alone with `--only=work`. |
| `tblappointly_services`, `tblappointly_service_staff`, `tblappointly_company_schedule`, `tblappointly_staff_working_hours`, option `appointly_blocked_days` | [booking page](scheduling-and-follow-up.md#online-booking-page) setup | Services with length, free time before and after, price (shown only), active flag and order; the staff who provide each; company hours; staff hours (rows set to "use company schedule" are left out, so those days follow the company); blocked days. Hours are replaced on each run. The page itself stays off until an admin turns it on. Run alone with `--only=booking`. |
| `tblappointly_appointments`, `tblappointly_attendees` | calendar visits | Title, time, address, notes, who it was booked for, and the provider and attendees. Linked to the contact's customer or to the lead, by ID or email. Cancelled and no-show → Cancelled; past visits → Completed; future ones that are pending (or page bookings with no status) → Waiting for confirmation; the rest Scheduled. Page bookings (source `external` with no staff creator) keep their service, the visitor's name, email and phone, and their 32-character hash, so old booking links still open. They are not shown in the portal and nobody is emailed. Run after `booking`, alone with `--only=visits`. |
| `tblgoogle_meet_meetings`, `tblgoogle_meet_attendees` | calendar appointments | Title, time, video call link, notes, recording address, and the staff who were in the meeting. Meetings left open in the old CRM arrive as completed once their time has passed. Run alone with `--only=meetings`. |
| `tblevents` | [personal events](scheduling-and-follow-up.md#personal-events) | Title, details, start and end (legacy times are New York time), color and the public flag (public → shared with everyone). Events of staff who were not imported are skipped. Run alone with `--only=events`. |
| `tblbookmarks`, `tblbookmark_locations`, `tblsmart_choice_links` | [links](links.md#import) | Suppliers, websites and phone numbers with their location, tags and "only me" setting, and the sidebar links that lead outside the old CRM. Run alone with `--only=bookmarks`. |
| `tblrec_candidate`, `tblrec_candidate_assessments`, `tblfiles` (`rec_cadidate_file`, `rec_candidate_driver`) | [job applicants](job-applications.md#import) | Contact details, position, answers, skills, notes, test scores, resumes and driver's licenses (from `recruitment/` in the uploads copy). ID numbers, birthday, religion and passwords are left behind. Job openings and interview schedules are counted as not imported. Run alone with `--only=applicants`. |
| `tblproduct_master`, `tblproduct_categories`, `tblorder_master`, `tblorder_items` | [online store](online-store.md#import) | Services with category, description, price, sale price and picture (from `products/` in the uploads copy), and old orders linked to their customer and invoice. Installs the Online store add-on when it was on. Run alone with `--only=store`. |
| `tbltodos` | [my to-do list](scheduling-and-follow-up.md#my-to-do-list) | Each item's text (HTML removed), owner and old order. Finished items go to Done with their finish time; the rest go to To do. Items of staff who were not imported are skipped. Run alone with `--only=todos`. |
| `tblreminders` | reminders | Those on a lead, customer, project or task. A reminder whose time has passed arrives as already sent, so nobody is notified again. Run alone with `--only=reminders`. |
| `tblproject_activity` | project activity feed | Who did what and when, in the new CRM's words, linked to the task when its name matches. Staff only. Run alone with `--only=timeline`. |
| `tblfiles`, `tblshared_customer_files` | customer files | Customers' own files are shared with the same contacts as before, not the whole account. Dropbox and Google Drive links come across as links. Read from `uploads/clients`, `projects`, `tasks`, `contracts`, `proposals`, `estimates`, `invoices`, `credit_notes` and `expenses`, each in a folder named by the record ID, and copied into private storage. Files on a contract, proposal, estimate, invoice, credit note or expense stay linked to that record and show on its page (see [customer files](customer-files.md#attachments-on-sales-records)). Expense receipts import even when the expense has no customer. Files staff shared with the customer stay visible in the portal; contact uploads stay theirs. Dropbox and Drive links are listed as skipped. |

Contracts and proposals import into [contracts and proposals](agreements.md), with their signing links, signatures and comments. Credit notes import as sales documents, and their uses on invoices (`tblcredits`) import as "credit" payments. Expenses import with their legacy category mapped to the closest new category, plus tax from `tbltaxes`. Unmapped categories are named in the note. Receipts come across with the files step. Subcontractors (`tblsmartsource_subcontractors`, and the older `tblsubcontractors`), suppliers (`tblsuppliers`) and Purchasing Hub vendors become [vendors](purchasing.md); subcontractor documents in `uploads/smartsource_subcontractors/{id}/` and `uploads/smartsource_subcontractors/subcontractor/{id}/` (where newer ones are saved) are copied privately. Run them again with `--only=purchasing`. Purchasing Hub orders and their lines become purchase orders. An order whose vendor row no longer exists in the legacy CRM is linked to the imported vendor with the email it was sent to; otherwise it goes under an inactive stand-in vendor ("Vendor #99 (missing in the old CRM)", one per missing vendor) to rename or merge, and the report lists each case. Subcontractor contracts, contract templates, project links, vendor quotes, vendor bills and the purchasing item catalog are counted but not imported yet. Permits (`tblsce_permits`) import onto their projects with their stage, change orders (`tblsce_change_orders`) import with their approval reference (numbered CO-001 onwards per project), a project's "Permit needed?" custom field turns on its final inspection gate, and its start date and "Scope of Work" field fill the [execution schedule](project-delivery.md#scope-of-work-and-the-execution-schedule) (see [permits and inspections](project-delivery.md#permits-and-inspections)). Project and task signatures and their photos import as [sign-offs and site photos](field-records.md). HR Payroll employee details and Employee Tracker assignments import as described in [team and payroll](team-and-payroll.md). Ticket priorities and attachments import with the tickets (see [support tickets](support-tickets.md)). Data with no matching feature yet is counted in the import report, so nobody assumes it came across.

## Notes

The `notes` step brings in [notes on customers and projects](scheduling-and-follow-up.md#notes) from `tblnotes`, with title, author, date and pin. A "date contacted" becomes the last line of the note. Notes marked personal stay private to their author. The legacy notes add-on had copied most project notes into `tblnotes`, so those import once. A `tblproject_notes` row it never copied was only shown to its author in the legacy CRM, so it arrives as a private note. Project discussions become staff notes on the project, with any replies and a line saying where they came from. Nothing in this step becomes visible to customers.

## Dates and times

The legacy CRM stored dates in its own time zone (America/New_York). The importer converts them to UTC, which is what the new CRM stores, and the screens show Eastern time again. Imports made before this was added saved the times 4 to 5 hours early. Running the import again corrects them.

## Not imported yet

The report ends with a count of legacy records that have no place in the new CRM: notes on staff, personal notes and call logs. Custom field values that can't be placed are listed one by one ([why](custom-fields.md#import)).

## Passwords

Staff and contacts keep signing in with the passwords they use today. The importer stores each legacy password hash (PHPass bcrypt `$2a$`/`$2y$`, or the portable `$P$` form) in `users.legacy_password_hash` and gives the account an unusable random Laravel password. At the first correct sign-in, the API checks the legacy hash, saves a normal Laravel hash of the same password and deletes the legacy one. A password reset or change also deletes it. A repeat import never restores a legacy hash for someone who has already signed in here. Accounts whose legacy hash is in another format are listed in the report and need "Forgot password".

Staff who used Google Authenticator in the legacy CRM keep the same authenticator entry. The importer copies the secret encrypted and turns two-step sign-in on. People who used email codes are listed in the report. They sign in with their password and can turn on two-step sign-in from their profile.

Emails must be unique across staff and contacts here. When a contact uses the same email as a staff member (or another contact), or a staff member has no valid email, the person is still imported, with their name, rights and records, but without an email or password. Staff come in deactivated and contacts with portal access turned off, and each is listed in the report with "imported without sign-in". To let them sign in, an administrator adds an email (**Staff** for staff, the customer page for contacts), turns access back on and sends a password link. A later import never takes away an email an administrator added.

The report counts each legacy row once per table. A table the importer reads twice, such as estimates (once to import them, once to link converted invoices), is counted on the first read only.

## Article images

Help center and training articles in the legacy CRM load their images from the old site. The import copies every image whose address path starts with `uploads/` (for example `https://crm.justsmartchoice.com/uploads/…` or a relative `uploads/…`) and that exists in the uploads copy into private storage (`content-images/`), and rewrites the article to `/content-images/{hash}`. The frontend serves that path from `GET /api/v1/public/content-images/{hash}`.

- The hash is random and 40 characters long. Images are public because articles are read in the public help center, and they are cached for a year.
- Only JPEG, PNG, GIF and WebP files up to 5 MB are copied.
- The same legacy file is stored once, and a re-run of the import reuses it (`content_images.source_key`).
- An `uploads/` image that isn't in the uploads copy keeps its old address and is listed in the report under `content_images`. Images hosted anywhere else are left alone.

## Links to the old CRM

Imported text can still point at the old CRM: logos and signatures in contract templates, videos in training articles, file paths typed into chat, links to old pages in task comments. Those break when the old CRM is turned off, so when the import is given `--old-host`, its last step (`links`, also on its own with `--only=links`) rewrites every address on that host in contract templates, contracts and proposals, announcements, help and training articles, team chat, saved replies, price list descriptions, sales document notes and lines, tasks, task comments and checklists, vendor websites and notes, project summaries and record notes:

| The old address is | It becomes |
| --- | --- |
| An image from `uploads/` or `media/` that is in the uploads or media copy | A content image, `/content-images/{hash}` (JPEG, PNG, GIF or WebP up to 5 MB), which also shows on public signing pages and PDFs |
| Another file from `uploads/`, `modules/prchat/uploads/` or `media/` that is in a copy | A file in the **Old CRM files** team folder of the [media library](media-library.md) (staff only), linked as `/media-file/{id}`. Files over 15 MB stay behind and are listed, so they can be hosted elsewhere and linked by hand |
| A merge field the old editor prefixed with its address, such as `…/admin/tickets/{support_link}` | The bare merge field. An image whose address was a merge field is removed |
| A customer link to an invoice, estimate, contract or proposal | The same document's link in the new CRM |
| A staff page for a contract, proposal, lead, project, customer, task, invoice, estimate or ticket | That record's page in the new CRM |
| Any other old page | The new CRM's staff start page (`/admin`), help center or home page |
| A file that is in no copy | Removed: an image leaves its alt text, a link keeps its words, typed text keeps the file name. Each is listed as a warning |

Addresses are matched on the exact host (with or without `www.`, `http:`, `https:` or `//`); longer host names and email addresses on that domain are left alone. Typed paths with spaces in them are matched to the file they name. The same file is copied once, and a re-run finds nothing left to change. The report row `old CRM links` counts rows checked, files copied, rows changed and addresses dropped.
