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

## Legacy import

The `team` step imports `tblhrp_employees_value`, which holds one row per staff member per month; the latest month wins. Job title, home address, SSN (or the income tax number when there's no SSN), bank name and account number come across encrypted. Contract and probation dates and the income tax rate go into notes. A staff member who already has details entered in the new CRM is skipped. Employee Tracker assignments (`tblemployees_tracker_assignments`) become two-hour calendar visits on the project with the crew member attending, shared with the customer and set to email them crew updates when the legacy "notify client" flag was on. The service type becomes the visit's type of work, and the last "on my way" the tracker sent becomes a crew update (see [crew jobs](scheduling-and-follow-up.md#crew-jobs)). Payroll column settings, payslip templates, payroll runs and the payment notification log are counted but not imported.

## Not ported yet

Payslips and their PDF templates, tax tables, deductions, insurance and commissions from HR Payroll, live GPS location, automatic ETAs and text messages from Employee Tracker (crew members send "on my way" with their own ETA by email instead), and staff viewing their own pay details.

## API

Under `/api/v1`, behind `auth:sanctum`, listed in `AccessMatrixTest`: `GET team`, `GET team/export`, `GET|PUT team/{member}`, `POST team/{member}/reveal`.
