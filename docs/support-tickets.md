# Support tickets

Customers open requests and reply from the portal. A ticket belongs to both an account and the contact who opened it. Other contacts in the same account do not see the ticket. Staff replies show the sender as **Support team** in the portal.

Administrators see all tickets and can select an assignee. Staff see and manage only their assigned tickets. Tickets open when a customer submits a request or replies. A staff response moves the ticket to **Awaiting customer**. Staff can close and reopen a conversation. A closed ticket cannot receive replies until reopened.

Administrators can enter `DELETE` to move a ticket to Trash. Restoring it also restores the existing conversation and assignment. The support API scopes records before reading or changing them, and serializes replies, status and assignment changes against the ticket row.

This release handles conversations inside the CRM. Legacy departments, priority, files, email notifications, incoming email and automatic closure still require migration. Import should retain contact, account, assignee and message provenance, then reconcile closed and active conversations before release.

Run `php artisan test --filter=SupportTicketsTest` in `backend/` for the permission, lifecycle and restore checks.
