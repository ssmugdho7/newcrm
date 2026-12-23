# Support tickets

Customers open requests and reply from the portal. A ticket belongs to both an account and the contact who opened it. Other contacts in the same account do not see the ticket. Staff replies show the sender as **Support team** in the portal.

Administrators and staff with the support grant see all tickets and can assign a ticket to one or more people. Other staff see and manage the tickets assigned to them and the tickets in their [departments](#departments). Tickets open when a customer submits a request or replies. A staff response moves the ticket to **Answered** (`awaiting_customer`) unless the person answering chooses another status. The statuses are the legacy ones: Open, In progress, Answered, On hold and Closed. Staff can close and reopen a conversation. A closed ticket cannot receive replies until reopened.

Administrators can enter `DELETE` to move a ticket to Trash. Restoring it also restores the existing conversation and assignment. The support API scopes records before reading or changing them, and serializes replies, status and assignment changes against the ticket row.

## The page and a ticket's page

`/admin/support` follows the legacy page: a counter per status, shortcuts (not closed, mine, unassigned, merged), filters, and a table with subject, tags, department, service, contact, status, priority, last reply and created. It sorts, exports to CSV and changes many tickets at once. A ticket the person may not change stays as it is and is counted.

A ticket's page has the legacy tabs: answer, notes (staff only, `record_notes`), reminders, the same person's other tickets, tasks and settings (subject, department, service, project, copies, people). Staff read the newest message on top. Custom fields and tags are at the side.

- **Merging** moves the messages, files, notes, reminders and tasks of tickets into a main one and closes the rest, which then point to it. Only tickets from the same contact (or the same guest email) can be merged, because that person reads everything in the main ticket. Email answers to a merged ticket land on the main one. It can't be undone.
- **Copy to (CC)**: up to 10 addresses that get every staff answer by email. They can't open the ticket in the portal.
- **Someone without a contact**: staff can open a ticket for a name and an email address. That person gets the answers by email, files included, and answers by email.
- **Services** (Support tickets > Departments and services, administrators) say what a ticket is about. Customers don't see them.
- **Project**: a ticket can be tied to a project of its customer and shows on that project's page. The person must be able to open the project.
- Left out: editing or deleting a message that was sent. Customers have it in their mail already.

Routes, all for staff: `GET /api/v1/support/tickets/summary` and `/export`, `POST /api/v1/support/tickets/bulk` (typed `DELETE` to delete; deleting, department and people need `support.manage`) and `/merge` (`ids`, `into`), `GET /api/v1/support/services`, and `POST`, `PATCH`, `DELETE /api/v1/support/services/{id}` for administrators. Old tickets get their service, project, copies and merges from `php artisan crm:complete-legacy-records`. Run `php artisan test --filter=SupportWorkspaceTest` in `backend/`.

## Priority

Every ticket has a priority: Low, Normal (the default), High or Urgent. Customers choose one when they open a ticket. Staff who can see a ticket can change its priority with its status. Both lists can be filtered by priority. The importer maps legacy priorities onto these four levels.

## Attachments

New tickets and replies can carry up to 5 files, 10 MB together, of the same types as account files (PDF, photos, Word, Excel and text). Files are stored privately and download through `/support-attachment/{ticket}/{file}`, which asks the API to check that the person can see the ticket. Customers see only attachments on their own tickets. Files that the importer brings from legacy tickets show under **Files from the original ticket**.

## Tickets opened by staff

Support managers (`support.manage`) can open a ticket for an active customer contact from **Support tickets > New ticket**, for example after a phone call. They choose the contact and can assign the ticket to several people. The ticket starts as **Answered**, records who opened it, and emails the contact when they have support access in the portal and email notices on. Everyone assigned gets an in-app notification. Assigning more people later notifies only the new ones.

The people are in `support_ticket_assignees`. The API takes `assignee_ids` (and still a single `assigned_to`) and answers with `assignees`. `support_tickets.assigned_to` keeps the first of them, so older code and the rollback of a release still work.

## Departments

**Support tickets > Departments and services** (`/admin/support/departments`) lists the departments, such as Roofing or Billing. Administrators add, rename and delete them, choose their members and can hide a department from customers. Staff can see the list.

- Customers pick a department (optional) when they open a ticket; hidden departments aren't offered to them. Support managers can pick any department when they open a ticket, and move a ticket to another department.
- Members of a department see its tickets, reply, and change status and priority, without the support grant. Moving a ticket out of a department takes their access away unless it's assigned to them.
- A new ticket, or a customer reply on an unassigned ticket, notifies support managers and the department's active members in the app.
- Both ticket lists show the department; the staff list can be filtered by it. Deleting a department (type `DELETE`) keeps its tickets, with no department.

Routes: `GET /api/v1/support/departments` (staff get members and ticket counts; customers get the names they may pick), `POST`, `PATCH` and `DELETE /api/v1/support/departments/{id}` for administrators. Tickets take `support_department_id` when created or updated, and `?department=` filters the list. Run `php artisan test --filter=SupportDepartmentsTest` in `backend/`.

## Email to ticket

Like the legacy CRM's email piping, each department can have its own mailbox. It is off until an administrator sets it up under **Support tickets > Departments > (department) > Email to ticket**: mail server, port, security (SSL/TLS, STARTTLS or none), folder (default `INBOX`), user name and password, then ticks **Check this mailbox every five minutes**.

- `php artisan crm:fetch-support-mail` runs every five minutes from the scheduler (once the Bluehost cron runs `schedule:run`; see [email](email.md#delivery-setup)). It reads up to 25 unread emails per department and marks each one read, or deletes it if **Delete emails from the mailbox once imported** is ticked. **Check mail now** runs the same read straight away (6 a minute) and shows what it found, or why it failed.
- An email from a customer contact whose portal access includes support opens a ticket in that department, from that contact. Its text becomes the first message.
- An email whose subject carries a ticket number, `[#123]` (what our ticket emails use) or the legacy `[Ticket ID: 123]`, is added as a reply when the sender can see that ticket in the portal. Quoted earlier messages are cut, and a closed or waiting ticket goes back to open. A number for someone else's ticket is ignored and a new ticket is opened instead.
- Up to 5 attachments of the usual support types, 10 MB each, are kept; the others are named in the message. Inline images in signatures are skipped.
- Nothing becomes a ticket from staff addresses, unknown senders, contacts without support access, auto-replies (`Auto-Submitted`, `Precedence: bulk/list/junk`, `X-Autoreply`), mailing lists, bounces (`mailer-daemon@`, `noreply@`, …) or our own addresses. Unknown senders and contacts without support access are reported to support managers and department members in the bell.
- Each email is handled once (by its Message-ID), even if it is read again.
- New tickets and replies notify staff the same way as tickets opened in the portal.

Access: only administrators see or change mailbox settings. The password is encrypted with `APP_KEY`, is write-only (blank keeps it; **Remove the saved password** clears it) and is never sent to the browser. Hosts that resolve to private or loopback addresses are refused. The last check time and error show on the department.

Import brings each legacy department's mailbox host, user name, folder and security across, switched off. Perfex encrypts the mailbox password with its own key, so type it again before turning email on.

Routes: `PATCH /api/v1/support/departments/{id}` takes `mail_enabled`, `imap_host`, `imap_port`, `imap_encryption`, `imap_username`, `imap_password`, `imap_password_clear`, `imap_folder` and `imap_delete_after_import`; `POST /api/v1/support/departments/{id}/mail-check` reads the mailbox now. Run `php artisan test --filter=SupportMailIntakeTest` in `backend/`.

## Saved replies

**Support tickets > Saved replies** (`/admin/support/replies`) holds ready-made answers. In the legacy CRM these were "predefined replies", and staff there had 1,148 of them. Every staff member can search and read them. Only administrators add, change and delete them, as with departments and in the legacy CRM. Deleting one needs typed `DELETE`. Tickets that already used a reply keep their text.

- On a ticket, staff choose **Insert saved reply**. That opens a search: matches on the reply's name come first, and every word must match. Staff can open a reply to preview it, then choose **Insert**. The text goes in at the cursor, or at the end, and staff can still edit it before sending. Customers never see the picker.
- On insert, `{contact_firstname}`, `{contact_lastname}`, `{ticket_subject}`, `{ticket_id}` and `{email_signature}` (the staff member's name) are filled in. About 230 legacy replies use `{contact_firstname}`. Any other `{field}`, and `[brackets]` such as `[date]`, stay as they are. A hint under the reply box asks staff to fill them in before sending.
- Saved replies are plain text with a 10,000-character limit, the same as a ticket reply, so an inserted reply can always be sent.

Routes:
- `GET /api/v1/support/predefined-replies` (`?q=`, 25 per page; it also returns `can_manage`) and `GET /api/v1/support/predefined-replies/{id}`: staff.
- `POST`, `PATCH` and `DELETE /api/v1/support/predefined-replies/{id}`: administrators.
- Tests: run `php artisan test --filter=SupportPredefinedReplyTest` in `backend/`.

**Import.** `php artisan crm:import-legacy --only=replies` brings `tbltickets_predefined_replies` across. It turns the legacy HTML into plain text:
- paragraphs and line breaks are kept;
- list items become `•` bullets;
- a link becomes `text (address)`;
- styles and scripts are dropped.

In the dry run against the 2026-12-05 export, all 1,148 replies were imported. The longest is 2,242 characters, and no HTML was left.

## Automatic closure

`php artisan crm:close-stale-tickets` runs daily. It closes tickets that have waited on the customer for longer than `CRM_TICKET_AUTO_CLOSE_DAYS` days. The default, `0`, turns it off. The customer can open a new request, and staff can reopen the ticket.

Import keeps contact, account, assignee, department, priority, message provenance and attachments, and brings departments (`tbldepartments`, with `hidefromclient`) and their staff (`tblstaff_departments`) across.

Run `php artisan test --filter='SupportTicketsTest|SupportWorkflowTest'` in `backend/` for the permission, lifecycle, attachment, priority and restore checks.
