# Recoverable CRM deletion

Administrators can delete a lead from **Leads** after opening its confirmation dialog and entering `DELETE` exactly. Laravel checks the permission and confirmation again. A deleted lead disappears from lists, search and dashboard counts. Its status, creator and assignments stay with the record. Open **Admin → Trash** to see who deleted it and restore it.

Trash supports leads, projects, tasks, milestones, support tickets, customer files, notes on customers and projects, draft sales documents, invoice payments, and vendor bills and quotes. Restoring a payment puts its amount back on the invoice, and is refused when the invoice no longer has room for it. When a module adds a delete action for an important CRM record, give its model a migration for `deleted_at` and `deleted_by`, use `HasCrmTrash`, register its name and display field in `backend/config/crm_trash.php`, and apply an explicit delete and restore policy. Update related searches, counters and record links. Test that related data and permissions behave correctly before and after restoration.

Current CRM Trash has no purge action. Add-on uninstall preserves its configuration for reinstall. cPanel owns mailbox and forwarding deletion, with separate typed confirmation in Hosting.
