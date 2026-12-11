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

## Crew jobs

This replaces the legacy Employee Tracker's job assignments. An appointment can have a **type of work** (install, inspection, repair and so on) and an **Email the customer when the crew is on the way** switch, which needs a customer.

**My jobs** (`/admin/my-jobs`) lists the visits you attend from today through the next 7 days, grouped by day. Each card has the address to drive to (the visit's location, or else the customer's service address), a Directions link, the customer's phone, the project, who else is going and the team notes. It's built for a phone.

- **On my way** asks roughly how long until you arrive (10 minutes to 1½ hours) and takes an optional note. **Arrived** needs no input. **Job done** takes an optional note and marks the visit completed.
- Attendees, the person who booked the visit and appointment managers can post updates. Updates can only be posted on a scheduled visit. The same update can't be sent twice within two minutes, and each person can send at most 20 updates a minute.
- Every update notifies the other attendees and the booker in the bell, and appears in the project's activity and on the calendar card.
- When the switch is on, **On my way** and **Arrived** email the customer's contacts who have the Projects portal right and email turned on. **Job done** never emails. The update records how many contacts were emailed.
- A visit shown in the portal also shows today's latest update, for example "Your crew is on the way, about 15 minutes out as of 9:40 AM".

Not ported: live GPS location, automatic ETA from maps, and text messages. The crew member picks the ETA.

API: `GET /api/v1/my-jobs?days=7` (staff, own visits only) and `POST /api/v1/appointments/{id}/updates` with `kind` (`on_the_way` with `eta_minutes` 1–480, `arrived` or `finished`) and an optional `note`.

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

## Notes

Customer and project pages have a **Notes** panel: an optional title, the text, the author and the date. Leads keep their own notes.

- **Access:** anyone on staff who can see the customer or project can read and add notes. Customers never see them, and the portal has no notes route. Someone who loses access to the record loses its notes too.
- **Private notes:** "Only I can see this note" hides it from everyone else, including administrators. The Trash list shows it as "Private note".
- **Changes:** only the author edits a note, which marks it "Edited". Anyone who can read it can pin it to the top. The author or an administrator can delete it after typing `DELETE`; it moves to Trash.
- **Side effects:** a shared note on a project adds "added a note" to the project's activity. A private one doesn't.
- **Limits:** title 150 characters, text 10,000. The page shows the 200 newest, pinned first.

API: `GET` and `POST /api/v1/record-notes`, `PATCH` and `DELETE /api/v1/record-notes/{note}`.

## Deploying

Run `php artisan migrate` (adds `appointments`, `appointment_attendees`, `reminders`, `call_logs`, `record_notes` and `crm_notifications`; crew jobs add `appointment_updates` and two appointment columns). Reminders need the Laravel scheduler, so the server needs the cron entry `* * * * * php /path/to/artisan schedule:run`, which also runs the daily recurring-invoice job.
