# Smart Choice CRM parity status

The rebuild is an isolated staging application. The current CRM is the reference and remains the system of record until the permission, data and workflow checks in the [legacy map](legacy-crm-map.md) are complete.

| Surface | Release gate |
| --- | --- |
| Staff sign-in and permissions | Map every active staff role and exception, disabled status, password recovery, MFA, OAuth and record visibility. Compare results as administrator, restricted staff and assignees. |
| Customer sign-in and ownership | Import accounts and contacts and reconcile contact permissions per feature. Check lists, detail routes, files and finance data across accounts and contacts. |
| Leads and contacts | Reconcile activities, and Facebook and Craigslist intake. Web-to-lead forms ([lead forms](lead-forms.md)) and CSV import ([lead import](lead-import.md)) are built. |
| Projects and tasks | Standalone to-dos (tasks without a project), task followers and repeating tasks are built and imported. Carry project members, milestones, scope-to-task generation, final inspection rules, task comments, followers, attachments, timers, billable states and per-task portal visibility. |
| Support | Departments and email to ticket (per-department IMAP mailbox) are built. Priority, attachments, staff-opened tickets, assignment alerts and auto-close are built. |
| Sales and finance | Port proposals, estimates, contracts, signatures, invoices, credits, payment schedules, expenses and receipts. Multiple taxes per line, fractional quantities, legacy numbering formats and PDF downloads with company details and logo, and attachment uploads on sales records, are built. Reconcile cents, converted relationships and immutable historical documents. Exercise Square in sandbox with the owner's account before going live. |
| Portal files and collaboration | Port private file sharing, Dropbox and Drive references, chat, customer reports, project photos and bookings. Verify source and customer permissions on download and removal. |
| Notifications and automation | Port bell messages, recipient-local task reminders, assignee and assigner workflows, recurrence, delivery retries and cron. Demonstrate recipient, timing and deduplication. |
| Add-on and integration parity | Confirm which legacy modules are active and inventory their documented configuration, provider credentials and hooks. Verify each module separately before moving its users. |
| Data and cutover | Rehearse a repeatable import from an approved export into isolated staging. Reconcile relationships, counts and monetary totals. Have one writer per workflow and a reviewed rollback before switching traffic. |

Track shipped features in the [local README](../README.md). Hosting and add-on management in the rebuild are described separately because the feature surface differs from the legacy add-ons.

## Implemented in the rebuild

Staff screens now cover lead intake and conversion, customer accounts and contacts, project and task assignments, milestones, support, private files, sales and finance (estimates, invoices, payments, recurring invoices, expenses and reports), staff roles with per-feature access, a shared calendar with appointments, reminders with in-app notifications, call logs, and CRM administration. The customer portal includes upcoming visits, account-scoped projects, published tasks and milestones, its own tickets, private document sharing, and published estimates and invoices.

Sales documents support drafts, issue and due dates, discounts and a tax rate, server-calculated USD totals, publication, voiding, estimate-to-invoice conversion, recorded payments with balances and overdue status, recurring invoice drafts, browser print/PDF, expenses, and a yearly finance report (see [sales and finance](sales-documents.md)). Published documents can be emailed to the contacts who may see them, and overdue reminders are optional (see [email](email.md)). Contracts and proposals, with typed-name and drawn signatures, are in [contracts and proposals](agreements.md). Credit notes can be applied to invoices. Subcontractors, suppliers and purchase orders are in [purchasing](purchasing.md). Site photos and signed project and task sign-offs are in [site photos and sign-offs](field-records.md). Staff employment and pay details, payroll hours and CSV export are in [team and payroll](team-and-payroll.md). Deposit, progress and balance payment schedules are built. Online card payments through Square are built (see [sales and finance](sales-documents.md#online-card-payments-square)). The [knowledge base](knowledge-base.md) is built, with its public help center at the legacy paths, the portal **Help** page and the import of all legacy articles. [Announcements](announcements.md) for staff and customers are built, with dismissals, and the legacy ones are imported. Legacy PDF templates and accounting reconciliation remain separate work.

The [active legacy inventory](legacy-active-modules.md) contains 104 enabled module entries from the production registry. Use it with the acceptance gates above to track parity by behavior rather than by menu label.
