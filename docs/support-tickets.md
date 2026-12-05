# Support tickets

Customers open requests and reply from the portal. A ticket belongs to both an account and the contact who opened it. Other contacts in the same account do not see the ticket. Staff replies show the sender as **Support team** in the portal.

Administrators see all tickets and can select an assignee. Staff see and manage only their assigned tickets. Tickets open when a customer submits a request or replies. A staff response moves the ticket to **Awaiting customer**. Staff can close and reopen a conversation. A closed ticket cannot receive replies until reopened.

Administrators can enter `DELETE` to move a ticket to Trash. Restoring it also restores the existing conversation and assignment. The support API scopes records before reading or changing them, and serializes replies, status and assignment changes against the ticket row.

## Priority

Every ticket has a priority: Low, Normal (the default), High or Urgent. Customers choose one when they open a ticket. Staff who can see a ticket can change its priority with its status. Both lists can be filtered by priority. The importer maps legacy priorities onto these four levels.

## Attachments

New tickets and replies can carry up to 5 files, 10 MB together, of the same types as account files (PDF, photos, Word, Excel and text). Files are stored privately and download through `/support-attachment/{ticket}/{file}`, which asks the API to check that the person can see the ticket. Customers see only attachments on their own tickets. Files that the importer brings from legacy tickets show under **Files from the original ticket**.

## Tickets opened by staff

Support managers (`support.manage`) can open a ticket for an active customer contact from **Support tickets > New ticket**, for example after a phone call. They choose the contact and can assign the ticket. The ticket starts as **Awaiting customer**, records who opened it, and emails the contact when they have support access in the portal and email notices on. The assignee gets an in-app notification. Assigning a ticket later also notifies the new assignee.

## Automatic closure

`php artisan crm:close-stale-tickets` runs daily. It closes tickets that have waited on the customer for longer than `CRM_TICKET_AUTO_CLOSE_DAYS` days. The default, `0`, turns it off. The customer can open a new request, and staff can reopen the ticket.

Legacy departments and incoming email are not migrated yet. Import keeps contact, account, assignee, priority, message provenance and attachments.

Run `php artisan test --filter='SupportTicketsTest|SupportWorkflowTest'` in `backend/` for the permission, lifecycle, attachment, priority and restore checks.
