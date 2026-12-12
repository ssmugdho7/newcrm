# Team and payroll

Replaces the employment and pay parts of the legacy HR Payroll add-on, and brings Employee Tracker job assignments into the calendar.

## Access

Everything here needs the **Manage team and payroll** grant (`hr.manage`) or an administrator. Staff without it can't see anyone's pay details, including their own, through the API or the pages. Customers never can.

## Team list

`/admin/team` lists every active staff member (and disabled ones who logged time in the period) with job title, employment type, pay rate, hours logged in the timesheet for the period, and estimated gross pay. The default period is the two weeks starting last Monday (New York time); any period up to 3 months can be chosen.

- Estimated gross = logged minutes × hourly rate. Salaried staff show "Salary" and aren't added to the total. It's an estimate before taxes and deductions, not a payslip.
- "Export CSV" downloads the same rows for the payroll provider. Cells that start with `=`, `+`, `-`, `@` or a tab are prefixed with `'` so spreadsheets don't run them as formulas.

## A team member's details

Job title, employee (W-2) or contractor (1099), hourly or yearly salary and rate, start and end dates, phone, emergency contact and notes. Saving sends the revision, so two people editing at once get "These details changed" instead of overwriting each other.

Private details are encrypted at rest with the app key (`APP_KEY`): home address, bank name, SSN or tax ID, routing number and account number.

- The SSN or tax ID, routing and account numbers are never sent to the browser in full. The page shows the last four digits.
- "Show" returns one full number and records who looked and when; the last 10 views are listed under "Who viewed full numbers". It is limited to 20 a minute.
- Leaving one of those fields blank keeps the stored number. Tick "Remove" to delete it.
- If `APP_KEY` is ever lost, the encrypted values can't be read. Keep the server's `.env` backed up (the deploy skill does).

## Personal details

Date of birth, marital status, children (name and date of birth, up to 12) and Facebook, LinkedIn and Instagram profile links.

- **Who**: each staff member sees and edits their own under **Your profile**. People with **Manage team and payroll** (`hr.manage`) and administrators see and edit everyone's on the team member page. Other staff and customers can't read them; the API refuses.
- **Validation**: the date of birth must be in the past and a child's can't be in the future. Marital status is one of single, married, domestic partnership, divorced, separated or widowed, or not given. A profile link must be on that network's own site (or a bare handle such as `@name`, which becomes the full address); links are stored as `https://`, and anything else is refused.
- **Storage**: `staff_personal_details`, one row per person, with who saved last. Children are encrypted with the app key. Saving sends the revision, so two people editing at once get "These details changed".

## Legacy import

The `team` step imports `tblhrp_employees_value`, which holds one row per staff member per month; the latest month wins. Job title, home address, SSN (or the income tax number when there's no SSN), bank name and account number come across encrypted. Contract and probation dates and the income tax rate go into notes. A staff member who already has details entered in the new CRM is skipped. The same step brings personal details from `tblstaff`: `birthday` (or `smart_choice_date_of_birth`), `marital_status` when it's one of the known values, `children_json` (empty entries dropped), and Facebook, LinkedIn and Instagram (the plain or `smart_choice_` column). Links to other sites are dropped. Details someone has saved in the new CRM are kept on a repeat import. Employee Tracker assignments (`tblemployees_tracker_assignments`) become two-hour calendar visits on the project with the crew member attending, shared with the customer and set to email them crew updates when the legacy "notify client" flag was on. The service type becomes the visit's type of work, and the last "on my way" the tracker sent becomes a crew update (see [crew jobs](scheduling-and-follow-up.md#crew-jobs)). Payroll column settings, payslip templates, payroll runs and the payment notification log are counted but not imported.

## Not ported yet

Payslips and their PDF templates, tax tables, deductions, insurance and commissions from HR Payroll, live GPS location, automatic ETAs and text messages from Employee Tracker (crew members send "on my way" with their own ETA by email instead), and staff viewing their own pay details.

## API

Under `/api/v1`, behind `auth:sanctum`, listed in `AccessMatrixTest`: `GET team`, `GET team/export`, `GET|PUT team/{member}`, `POST team/{member}/reveal`, `GET|PUT team/{member}/personal-details` (hr.manage) and `GET|PUT profile/personal-details` (the signed-in staff member).

## Time off

This replaces the legacy `smartchoice_time_off` add-on. **Time off** (`/admin/time-off`) is open to every staff member.

- **Asking.** Staff choose a type (vacation, sick, personal, medical appointment, education or training, family, bereavement, other), a short description, a start and end in Eastern time, and optional details. Requests cover hours or days, like the legacy ones, up to a year. They can also name people to tell. Those people can see the request but don't decide it.
- **Deciding.** Administrators and staff with the new **Approve time off** grant (`time_off.approve`) see every request and approve or decline pending ones. Declining needs a note. An approver can't decide their own request; an administrator can, as in the legacy data.
- **Cancelling.** The requester can cancel a pending request, or an approved one that hasn't started.
- **Notifications.** A new request notifies approvers and the people named. A decision notifies the requester and the people named. Cancelling an approved request notifies approvers. These are bell notifications. The legacy email option isn't carried over.
- **Who is out** lists approved time off that hasn't ended.
- There are no balances or allowances, and time off doesn't feed payroll or the calendar. The legacy module had none either.
- **Import.** Requests import with their status (legacy "rejected" becomes declined), reviewer, note and the people told. A legacy type not on the list becomes Other, with the old type kept in the details. Comments are added to the details. The legacy attachments are counted in the report but not imported.

API: `GET /api/v1/time-off?view=mine|review|upcoming|past`, `POST /api/v1/time-off`, `POST /api/v1/time-off/{id}/decision` (`approve` or `decline` with `note`), `POST /api/v1/time-off/{id}/cancel`.

## Work log

This replaces the legacy `smart_daily_productivity` add-on, which one staff member used as a daily log.

- **Work log** (`/admin/work-log`) is open to every staff member. Each entry has a day (no later than tomorrow), what was worked on, the kind of work (project, contract, client task, research, client ticket or other), optional minutes up to a day, and optional notes. Entries are grouped by day with the day's total.
- Staff see and change only their own log. Administrators and staff with **Manage team and payroll** (`hr.manage`) can read everyone's log and filter by person or show everyone. Only the author or an administrator can change or delete an entry, and deleting needs typed DELETE.
- The log is separate from task timers and the timesheet. Nothing is added to it automatically. The legacy automatic entries were switched off and never ran.
- **Import:** the legacy entries come across with their category. Zero minutes become blank. The legacy scores aren't imported: their targets were never saved, so every day was rated "High Performance". Logs, checklist items and alarms from the add-on aren't imported either.

API: `GET /api/v1/work-log?from&to&user_id` (up to 92 days; an empty `user_id` means everyone, for those who may see it), `POST /api/v1/work-log`, `PUT|DELETE /api/v1/work-log/{id}`.
