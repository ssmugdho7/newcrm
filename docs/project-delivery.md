# Project and task delivery

Administrators create a project for an existing customer account, set its status and summary, and select a project team. The project retains its original customer account after creation. The staff project list and detail apply team membership for staff accounts. Administrators can review all projects.

Administrators create and edit project tasks, set due dates and choose one or more project team members. Assigned staff can update a task's status in one of their projects. An administrator must reassign affected tasks before removing staff from the team. Assignment and task creation share one database transaction.

The customer portal displays projects belonging to the signed-in customer's account when project visibility is enabled. Project summaries are customer-facing once published. Within those projects only explicitly published tasks are visible. The API exposes their names, statuses and due dates and keeps assignment details and task descriptions in the staff workspace.

An administrator enters `DELETE` to trash a project or task. Trashing a project temporarily hides all its tasks. Restoring it makes active tasks available again and preserves the state of separately trashed tasks. Project and task records can both be restored through **Trash**.

Project milestones have a target date and a status. Administrators can add, edit, publish or trash milestones. The portal lists only published milestones for the account’s visible projects.

## The Projects page and a project's page

Rebuilt to work like the legacy pages (`/admin/projects`), with these parts:

- **List**: counters (active / all, overdue, contract value, billed, permitted), the statuses in use with their counts, then the legacy columns: #, name, customer, tags, start date, deadline, members, status, progress. Contract value, billing type, estimated hours, tasks and the company's own fields can be added under **Columns**. Filters, sort, CSV export, and changing the status of or trashing many at once. **Show as a timeline** draws them all.
- **Statuses**: the 23 legacy statuses are seeded, and administrators edit them under **Settings > Project statuses** (`project_statuses`). Each stands for a phase (`planning`, `in_progress`, `completed`, `cancelled`), kept in `projects.status`. Rules, the portal and older records use the phase. A status in use can't be removed or change its phase. Finishing a project still needs its permits to have passed final inspection, one by one or in bulk.
- **Project page**: money on top, then one tab at a time (overview, tasks, timesheets, milestones, timeline, permits, change orders, files, subcontractors, proposals, estimates, invoices, expenses, credit notes, contracts, appointments, reminders, notes, activity). Only the open tab is read.
- **Dates**: a deadline, and **Adjust timeline** with a reason. The change or delay note goes into the activity log.
- **Progress** follows the finished tasks, or is set by hand.
- **Copy project** takes the description, price, tags and own fields, and what is ticked of the team, milestones and tasks (with checklists, assignees, followers). Dates keep their distance from the start. Permits, money and files don't come along.
- **Invoice project** (`sales.manage`) starts a draft from an amount of the price, or the logged hours that aren't on an invoice yet (one line, a line per task or per timesheet), and billable expenses. `billed_document_id` on `time_entries` and `expenses` keeps them from being billed twice; trashing the invoice frees them.

Access: staff see the projects they are on; `projects.manage` sees and changes all. Contract value and hourly rates need `projects.manage` or `sales.view`; invoiced, paid, expenses and margin need `sales.view`; a pin belongs to one person. New team members get a notification.

Evidence from the legacy database: `php artisan crm:complete-legacy-records` (from a restored **copy**, `--dry-run` first) fills in each project's own status, deadline, price, hours and progress, each task's start, priority, milestone and rate, and milestone descriptions. It only fills what is empty and leaves a status changed here alone.

Left out: project discussions as a separate tab (four in the legacy data, imported as notes), the "project created" email to customers, and "export project data" (the closeout PDF and the CSV cover it). Support tickets linked to a project come with the tickets page.

Run `php artisan test --filter=ProjectWorkspaceTest` in `backend/`.

## The Tasks page and a task's page

Laid out like the legacy ones.

- **List**: a card per status with everyone's count and yours, then the legacy columns: #, task and what it is about, status, start, due, assigned, tags, priority; checklist, milestone, creator and finished date can be added. Status and priority save from the row. Statuses are not started, in progress, awaiting feedback, testing and completed.
- Filters, shortcuts, export (`GET /tasks/export`), counters (`GET /tasks/summary`) and bulk changes (`POST /tasks/bulk`) use `App\Support\TaskList`. **Board** shows a column per status. A bulk change skips the tasks the person may not change and says how many.
- **Related to**: a task can be about a customer, lead, project, estimate, invoice, contract, proposal, ticket or expense. Linking needs access to that record. The task shows the record's name to everyone on it, and a link only to who may open it.
- **Public** tasks are visible to all staff, as in the legacy CRM; only their creator, assignees and project managers change them.
- **Checklist** items can be given to a person (`assigned_to`) and kept for other tasks (`GET|POST /checklist-templates`, `DELETE /checklist-templates/{id}` by its creator or a project manager).
- **Files** on a task are staff-only and open to everyone who can see the task.
- **Copy task** (`POST /tasks/{task}/copy`) takes the people, followers, checklist (unticked) and tags that are ticked.
- **Tasks overview** (`GET /tasks/overview`) lists each person's tasks of a month, finished on time or late, with the time logged.

`php artisan test --filter=TaskWorkspaceTest` covers these and who may do them.

## Standalone to-dos

A task doesn't need a project. Any staff member can add a to-do from **Tasks → New task** (`/admin/tasks/new`), optionally about another record (see below), and assign it to active staff. The creator, its assignees and staff with **Manage projects** can see it. The creator and project managers can edit or trash it; assignees can update its status. A standalone to-do is never shown in the customer portal. Its checklist, discussion and timer work as on a project task; time logged on it has no project. The "Related to" filter finds the tasks about each kind of record. Legacy tasks that weren't on a project import as standalone to-dos (see [importing the legacy CRM](legacy-import.md)).

Routes: `POST /api/v1/tasks` (any staff; `projects.manage` when `project_id` is set), `PUT|DELETE /api/v1/tasks/{task}` (project managers, or the creator of a standalone to-do).

## Followers

Staff can follow a task to hear about it without being assigned, like legacy task followers. Anyone who can see a task can **Follow** or **Stop following** it on the task page. Whoever can edit the task can also pick its followers in **Edit task**. On a project task, followers must be in the project team, the same rule as assignees. On a standalone to-do, followers can be any active staff member, and following is enough to see the to-do. If you stop following a to-do you otherwise can't see, the page takes you back to Tasks.

Assignees and followers get a bell notification (and an email, if they keep email notifications on) when someone comments or changes the task's status. The person who made the change isn't notified. The import brings across `tbltask_followers` for staff who were imported.

Routes: `POST|DELETE /api/v1/tasks/{task}/follow` (any staff member who can see the task). `POST /api/v1/tasks` and `PUT /api/v1/tasks/{task}` take `follower_ids`; leaving it out keeps the current followers. Run `php artisan test --filter=TaskFollowersTest` in `backend/`.

## Repeating tasks

Like the legacy CRM's recurring tasks, a task can repeat every N days, weeks, months or years, and can optionally stop after a set number of copies. Set this under **Repeat** when you create or edit a task. Anyone who can edit the task can change it, and clearing **Every** stops it.

- `php artisan crm:recurring-tasks` runs daily at 05:30. When a task's next date arrives, it creates a fresh copy: same name, description, project or customer link, portal visibility, assignees, followers and checklist (unticked), with status Not started and due on that date. The copy doesn't repeat itself and links back to the original. Its assignees are notified.
- The first copy is due one cycle after the task's due date, or after today if it has none. Months and years never overflow (31 Jan + 1 month is 28/29 Feb). If the scheduler missed several cycles, only one copy is made, for the latest missed date.
- Changing the rule or the due date restarts the count. A task in Trash, or on a project in Trash, pauses until it is restored.
- The task page shows the rule, how many copies have been made and the next date.
- The import brings across `recurring`, `repeat_every`, `recurring_type`, `cycles`, `total_cycles` and `last_recurring_date`, and links legacy copies (`is_recurring_from`) to their original.

Run `php artisan test --filter=TaskRecurrenceTest` in `backend/`.

## Checklists, discussion and time

Each task has a checklist, a staff-only discussion and a time log. Anyone who can see a task can add checklist items, tick them off and comment. Authors and project managers can delete comments. Checklist items record who completed them and when.

Staff track time with a timer or by logging minutes manually against a date. Each person has one running timer: starting another stops the first. The running timer shows in the workspace header on every page. An entry is capped at 16 hours. **Timesheet** (`/admin/time`) shows a week of entries grouped by day; managers with `projects.manage` can view anyone's week.

Project pages show an activity timeline (task changes, status moves, checklist ticks, comments, time logged, milestone edits) and a time summary by person and task. The activity log is append-only.

## Scope of work and the execution schedule

This ports the legacy scope converter (`sc_admin_fixes`, "Convert Scope to Tasks" and the overview's execution schedule).

- The project form has a start date and a staff-only **Scope of work**. Customers never see the scope; the portal shows only the summary.
- A line that starts with `Day N:` or `Step N -` (also `–`, `—` or `:`, any case) begins a day; the lines under it are its details. Text before the first heading is ignored. "Step 3" is the same as "Day 3". The schedule reads the scope of work, or the summary when the scope is empty.
- Day N falls on start date + (N − 1) days. N must be 1 to 366, and a scope can have at most 100 days.
- The **Execution schedule** panel lists each day with its date, details and the status of its task, or "Not scheduled". Anyone who can see the project sees it.
- **Create tasks from scope** (project managers, `projects.manage`) makes one staff-only task per day that has none: named "Day N: title", due on that day, with the heading and details as its description. It needs a start date.
  - Running it again only adds missing days. A day matches its task by a key from its lower-cased name, or by the exact name, so editing the details keeps the match, while changing the title or day number makes a new task.
  - A task that was deleted still counts, so the next run doesn't bring it back. Existing tasks are never changed or removed.
  - It runs in one transaction, one run per project at a time ("Another scope conversion is running. Please try again."), and is recorded in the project activity.
- The import brings over each project's start date and its "Scope of Work" custom field, whole, with line breaks. In the legacy data only one project had day headings and it was never converted, so no tasks come from this.
- The legacy `project_templates` module was switched off, had one test template and no projects made from it, so it isn't ported.

API: `GET /api/v1/projects/{id}/scope` (the schedule) and `POST /api/v1/projects/{id}/scope-tasks` (answers `created`, `skipped` and the new schedule; 422 with the reason when there are no headings, no start date or a day out of range).

## Permits and inspections

This ports the legacy permit controls (`sc_admin_fixes` with `smart_choice_enterprise_core`) and their final inspection gate.

- **Permit needed** is a checkbox on the project form. The legacy CRM drove it from a project custom field named like "Permit needed?" or "Permit required" set to yes, 1 or required, and the import reads that field.
- The **Permits and inspections** panel on a project lists each permit: type, number, city or county, applied, issued and expiry dates, notes, and a stage. The stages are Notice of commencement, Plan review, Permit issued, Rough inspections and Final inspection passed. A passed permit keeps its pass date, which is today unless one is entered.
- **The gate:** a project marked **Permit needed** can't be moved to Completed until it has at least one permit and every permit is at Final inspection passed. The API answers 422 with the legacy wording, "Record a passed final inspection for each required permit before finishing this project."
  - Unticking **Permit needed** in the same save doesn't get around it, because the saved setting still counts. Untick it, save, then finish.
  - A new project marked **Permit needed** can't be created as Completed.
  - There is no override, for administrators either, the same as the legacy CRM.
- Staff who can see the project can read its permits. Project managers (`projects.manage`) add, change and remove them. Changes use an optimistic revision, and removal needs typed DELETE. Adding, changing a stage and removing are recorded in the project activity.

### Change orders and the closeout PDF

These come from the same legacy page.

- **Change orders.** A change order is numbered per project (CO-001, CO-002 and so on). It has a title, details, an amount in dollars (negative for a credit) and an optional schedule change in days.
  - It starts as a **draft**. A draft can be edited, or deleted with typed DELETE.
  - **Approve** needs the customer's approval reference (for example "Signed copy 12/10"). It records who approved it and when.
  - An approved change order can't be edited or deleted, only **voided**.
  - The panel shows the total of approved changes and the days they add.
  - Every step is recorded in the project activity.
  - Staff who can see the project read change orders. Project managers write them. Changes use an optimistic revision.
- **Closeout PDF** (`/project-closeout/{id}`, API `GET /api/v1/projects/{id}/closeout-pdf`). Any staff member who can see the project can download it. It contains:
  - the company header;
  - the project, customer and service address, and status;
  - every permit with its stage, issue and final-pass dates, and whether the final inspection gate is satisfied;
  - approved change orders, with their total;
  - the sign-offs.

API: `GET|POST /api/v1/projects/{id}/change-orders`, `PUT|DELETE /api/v1/projects/{id}/change-orders/{order}`, `POST /api/v1/projects/{id}/change-orders/{order}/transition` (`approve` with `approval_reference`, or `void`).

API: `GET|POST /api/v1/projects/{id}/permits` and `PUT|DELETE /api/v1/projects/{id}/permits/{permit}`. The list's `meta` carries `permit_required` and `can_finish`.

The workflow still omits configurable contact capabilities. Reconcile those and old project-team membership before importing live project data.
