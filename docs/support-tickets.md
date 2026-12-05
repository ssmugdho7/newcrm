# Support tickets

Customers open requests and reply from the portal. A ticket belongs to both an account and the contact who opened it. Other contacts in the same account do not see the ticket. Staff replies show the sender as **Support team** in the portal.

Administrators and staff with the support grant see all tickets and can select an assignee. Other staff see and manage the tickets assigned to them and the tickets in their [departments](#departments). Tickets open when a customer submits a request or replies. A staff response moves the ticket to **Awaiting customer**. Staff can close and reopen a conversation. A closed ticket cannot receive replies until reopened.

Administrators can enter `DELETE` to move a ticket to Trash. Restoring it also restores the existing conversation and assignment. The support API scopes records before reading or changing them, and serializes replies, status and assignment changes against the ticket row.

## Priority

Every ticket has a priority: Low, Normal (the default), High or Urgent. Customers choose one when they open a ticket. Staff who can see a ticket can change its priority with its status. Both lists can be filtered by priority. The importer maps legacy priorities onto these four levels.

## Attachments

New tickets and replies can carry up to 5 files, 10 MB together, of the same types as account files (PDF, photos, Word, Excel and text). Files are stored privately and download through `/support-attachment/{ticket}/{file}`, which asks the API to check that the person can see the ticket. Customers see only attachments on their own tickets. Files that the importer brings from legacy tickets show under **Files from the original ticket**.

## Tickets opened by staff

Support managers (`support.manage`) can open a ticket for an active customer contact from **Support tickets > New ticket**, for example after a phone call. They choose the contact and can assign the ticket. The ticket starts as **Awaiting customer**, records who opened it, and emails the contact when they have support access in the portal and email notices on. The assignee gets an in-app notification. Assigning a ticket later also notifies the new assignee.

## Departments

**Support tickets > Departments** (`/admin/support/departments`) lists the departments, such as Roofing or Billing. Administrators add, rename and delete them, choose their members and can hide a department from customers. Staff can see the list.

- Customers pick a department (optional) when they open a ticket; hidden departments aren't offered to them. Support managers can pick any department when they open a ticket, and move a ticket to another department.
- Members of a department see its tickets, reply, and change status and priority, without the support grant. Moving a ticket out of a department takes their access away unless it's assigned to them.
- A new ticket, or a customer reply on an unassigned ticket, notifies support managers and the department's active members in the app.
- Both ticket lists show the department; the staff list can be filtered by it. Deleting a department (type `DELETE`) keeps its tickets, with no department.

Routes: `GET /api/v1/support/departments` (staff get members and ticket counts; customers get the names they may pick), `POST`, `PATCH` and `DELETE /api/v1/support/departments/{id}` for administrators. Tickets take `support_department_id` when created or updated, and `?department=` filters the list. Run `php artisan test --filter=SupportDepartmentsTest` in `backend/`.

## Automatic closure

`php artisan crm:close-stale-tickets` runs daily. It closes tickets that have waited on the customer for longer than `CRM_TICKET_AUTO_CLOSE_DAYS` days. The default, `0`, turns it off. The customer can open a new request, and staff can reopen the ticket.

Incoming email is not migrated yet. Import keeps contact, account, assignee, department, priority, message provenance and attachments, and brings departments (`tbldepartments`, with `hidefromclient`) and their staff (`tblstaff_departments`) across.

Run `php artisan test --filter='SupportTicketsTest|SupportWorkflowTest'` in `backend/` for the permission, lifecycle, attachment, priority and restore checks.
