# Project and task delivery

Administrators create a project for an existing customer account, set its status and summary, and select a project team. The project retains its original customer account after creation. The staff project list and detail apply team membership for staff accounts. Administrators can review all projects.

Administrators create and edit project tasks, set due dates and choose one or more project team members. Assigned staff can update a task's status in one of their projects. An administrator must reassign affected tasks before removing staff from the team. Assignment and task creation share one database transaction.

The customer portal displays projects belonging to the signed-in customer's account when project visibility is enabled. Project summaries are customer-facing once published. Within those projects only explicitly published tasks are visible. The API exposes their names, statuses and due dates and keeps assignment details and task descriptions in the staff workspace.

An administrator enters `DELETE` to trash a project or task. Trashing a project temporarily hides all its tasks. Restoring it makes active tasks available again and preserves the state of separately trashed tasks. Project and task records can both be restored through **Trash**.

Project milestones have a target date and a status. Administrators can add, edit, publish or trash milestones. The portal lists only published milestones for the account’s visible projects.

## Checklists, discussion and time

Each task has a checklist, a staff-only discussion and a time log. Anyone who can see a task can add checklist items, tick them off and comment. Authors and project managers can delete comments. Checklist items record who completed them and when.

Staff track time with a timer or by logging minutes manually against a date. Each person has one running timer: starting another stops the first. The running timer shows in the workspace header on every page. An entry is capped at 16 hours. **Timesheet** (`/admin/time`) shows a week of entries grouped by day; managers with `projects.manage` can view anyone's week.

Project pages show an activity timeline (task changes, status moves, checklist ticks, comments, time logged, milestone edits) and a time summary by person and task. The activity log is append-only.

The workflow still omits attachment migration, recurrence and reminder delivery, configurable contact capabilities, and the legacy inspection completion gates. Reconcile those behaviors and old project-team membership before importing live project data.
