# Scheduling and follow-up

This group replaces the legacy `appointly`, `reminder`, `smartchoice_daily_reminders` and `call_logs` add-ons with built-in features. All times are entered and shown in Eastern time (America/New_York) and stored in UTC.

## Appointments

**Calendar** (`/admin/calendar`) shows a month grid with the selected day's agenda beside it. **Just mine** narrows it to appointments you attend. An appointment has a title, start and end (up to 14 days), location, team notes, attendees and a status (scheduled, completed or cancelled). It can be linked to a project, a lead and a customer. Linking a project sets the customer from the project.

- Staff see appointments they booked or attend. The **Manage every appointment** grant (`appointments.manage`) sees and edits all of them.
- The creator, any attendee or a grant holder can edit. Deleting moves it to Trash; cancelling keeps it on the calendar, struck through.
- Staff can link only leads they can see and projects they work on. Choosing a customer directly needs a customer-picking grant.
- **Show it in the customer's portal** publishes the title, time, location, status and attendee names on the portal home page under **Upcoming visits**. Team notes stay internal.
- Attendees get a notification when they're added, and existing attendees are told when the time or status changes.

Lead, customer and project pages have a **Book appointment** button that pre-fills the link.

## Reminders

Reminders can be set on any lead, customer, project or task the user can see, for themselves or for a teammate who can also see the record. **Reminders** (`/admin/reminders`) lists open reminders grouped into due now, later today and coming up, plus a Done view.

The scheduler runs `crm:send-reminders` every minute. Each due reminder becomes one bell notification; each reminder is claimed in a locked transaction, so overlapping runs never notify twice. Changing a reminder's time re-arms it. Reminders are in-app only for now; email delivery is separate work.

## Notifications

The bell in the staff top bar shows the latest 30 notices and an unread count, and refreshes every minute while the tab is visible. Notices are created for:

| Event | Who hears |
| --- | --- |
| Reminder comes due | The person reminded |
| Added to an appointment | New attendees |
| Appointment rescheduled, completed or cancelled | Other attendees |
| Assigned a task | Newly assigned staff |
| Comment on a task | The task's assignees |
| Assigned a new lead | The lead's assignees |

The person who caused an event is never notified about it.

## Call logs

Lead and customer pages have a **Calls** panel: direction, outcome (answered, voicemail, no answer, busy, wrong number), number, minutes, time and notes. Anyone who can see the record can log and read calls. The caller or an administrator can delete one; it moves to Trash.

## Deploying

Run `php artisan migrate` (adds `appointments`, `appointment_attendees`, `reminders`, `call_logs` and `crm_notifications`). Reminders need the Laravel scheduler, so the server needs the cron entry `* * * * * php /path/to/artisan schedule:run`, which also runs the daily recurring-invoice job.
