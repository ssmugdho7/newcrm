# Scheduling and follow-up

This group replaces the legacy `appointly`, `reminder`, `smartchoice_daily_reminders` and `call_logs` add-ons with built-in features. All times are entered and shown in Eastern time (America/New_York) and stored in UTC.

## Appointments

**Calendar** (`/admin/calendar`) shows a month grid with the selected day's agenda beside it. **Just mine** narrows it to appointments you attend. An appointment has a title, start and end (up to 14 days), location, team notes, attendees and a status (scheduled, completed or cancelled). It can be linked to a project, a lead and a customer. Linking a project sets the customer from the project.

- Staff see appointments they booked or attend. The **Manage every appointment** grant (`appointments.manage`) sees and edits all of them.
- The creator, any attendee or a grant holder can edit. Deleting moves it to Trash; cancelling keeps it on the calendar, struck through.
- Staff can link only leads they can see and projects they work on. Choosing a customer directly needs a customer-picking grant.
- **Show it in the customer's portal** publishes the title, time, location, status and attendee names on the portal home page under **Upcoming visits**. Team notes stay internal.
- **Video call link** takes any `https://` link (Google Meet, Zoom) or makes a new Jitsi Meet room with a name nobody can guess, as the old CRM's meetings did. Attendees see **Join the video call** on the calendar and in My jobs, and the customer sees it in the portal when the appointment is shown there. Anyone who has the link can join.
- Attendees get a notification when they're added, and existing attendees are told when the time or status changes.

Lead, customer and project pages have a **Book appointment** button that pre-fills the link.

## Personal events

Staff keep their own entries on the calendar, like the legacy CRM's personal events: a dentist visit, a day off, "office closed". Use **Add event** on the calendar (`/admin/calendar/events/new`).

| Who | What |
| --- | --- |
| Any staff member | Add events. See their own events, and everyone's shared events. "Just mine" shows only their own. |
| The owner, or an administrator | Edit or delete the event. Deleting needs typed confirmation and can't be undone. |
| Customers | Never see these events. The API answers 403. |

- An event has a title, a start, an optional end (up to 31 days later), optional details, a color, and "Show it on everyone's calendar".
- Events are not appointments: they have no attendees, customer, emails or reminders, and nothing is sent when one is added.

## My to-do list

Every staff member has a private to-do list at **My to-dos** (`/admin/todos`), like the legacy CRM's "My to-do items". Items sit in three columns: **To do**, **In progress** and **Done**. The page shows them as a board (the default) or as a stacked list.

| Who | What |
| --- | --- |
| The staff member | Add, edit, move, reorder and delete their own items. |
| Anyone else, administrators included | Can't see or change the list. Someone else's item answers 404. |
| Customers | Have no list. The API answers 403. |

- New items go to the top of **To do**. An item is up to 1,000 characters.
- Drag a card onto another card to put it before that card, or onto a column to put it at the end. Without a mouse, use the checkbox (done or not done), **Move to** (puts it on top of that column) and the up and down arrows. Every move saves the order of the column it lands in (`POST /api/v1/todos/reorder`).
- Moving an item to **Done** records when it was finished; moving it out clears that.
- The page shows every open item and the latest 100 finished ones. Older finished items stay saved, and the count says how many there are.
- Deleting an item needs typed confirmation and can't be undone. A list holds up to 5,000 items.

## Your overview

The staff overview (`/admin`) is made of widgets. **Customize** on the banner opens a short list where each person ticks the widgets they want and drags them (or uses the arrows) into their own order. **Save layout** keeps it on their account; **Reset to standard** goes back to the default. Like the legacy dashboard options, the layout is per person and nobody else's overview changes.

| Widget | Shows | Who has it |
| --- | --- | --- |
| Announcements | Current staff announcements | All staff |
| Lead totals, Pipeline mix, Recent leads | Leads the person can see | All staff |
| My to-dos | Open items from [My to-do list](#my-to-do-list), in progress first | All staff |
| My open tasks | Unfinished tasks assigned to the person, soonest due first, with the overdue count | All staff |
| Coming up this week | The person's appointments and their own or shared calendar events over the next 7 days | All staff |
| Unpaid invoices | Money owed on published invoices, and how much is overdue | Staff with "See sales and finance" |
| World clocks | The current time in the person's chosen cities (New York and Los Angeles until they pick), with today or tomorrow and the difference from their own clock | All staff |

- `PUT /api/v1/dashboard/layout` takes `order` and `hidden` lists of widget keys. Keys the person may not have are refused. Empty lists reset the layout.
- A widget the person never placed (a new one, or one they were just granted) appears in its standard position. One they lose access to disappears.
- Hidden widgets aren't worked out at all, so a person who hides everything gets a quick page with a link back to Customize.
- **World clocks** (the legacy bottom-bar clocks): **Change cities** picks up to 6 time zones, saved on the person's account (`PUT /api/v1/dashboard/clocks` with `zones`; an empty list goes back to the standard clocks). The times tick in the browser.
- The legacy CRM made you drag full-size widgets down a long page. Here the list is compact, so the whole order fits on a phone screen while dragging.

## Online booking page

The public booking page (`/forms/booking`, legacy Appointly's `/booking-link`) lets customers and visitors ask for a visit. It replaces the legacy addresses `/booking-link`, `/smart-choice-booking`, `/book-appointment`, `/schedule-appointment`, `/appointments` and the `/appointly/...` booking pages, which redirect to it, as does `/book`. Add `?embed=1` to put it in an iframe on the company website.

- **Steps:** choose a service, then the person (skipped when only one person offers it), then a day and a free time, then name and email (required), phone, the visit address and a note (optional). Times are shown in Eastern time.
- **Free times** start every 30 minutes. The first is opening time plus the service's free time before; the visit plus its free time after must end by closing time. A time is taken when the person already has a requested or scheduled appointment that overlaps it, free time included. Days blocked in the settings, days past the booking window and times inside the notice period are never offered. The API checks all of this again when the booking is sent, under a lock per staff member, so two visitors can't take the same time.
- **Hours:** company hours per weekday, and optional own hours per staff member. Someone without their own hours is bookable whenever the company is open.
- **What a booking creates:** an appointment with status **Waiting for confirmation** (`requested`), attended by the chosen person, with the visitor's name, email and phone kept on it. It links to the customer whose contact has that email, otherwise to the newest lead with that email. No lead is created and nothing shows in the portal. The person booked and everyone with the appointments grant get a notification (and email, if they keep email notifications on). The visitor gets a "request received" email with a private link.
- **Confirming:** the calendar lists bookings waiting for confirmation. The person booked or a grant holder opens one and chooses **Confirm** (status Scheduled) or **Decline** (status Cancelled), with an optional note. The visitor is emailed either way.
- **The private link** (`/booking/{key}`, also legacy `/appointly/appointment/{hash}`) shows the service, time, person, address and status. Until the visit starts, the visitor can cancel there; the appointment is cancelled, their reason is added to the notes and staff are notified.
- **Setup** (`/admin/calendar/booking`, appointments grant): turn the page on, welcome text, how many days ahead people can book (default 60), hours of notice (default 2), closed days, services (name, description, length, free time before and after, a price shown for information only, who offers it, order, shown or hidden) and hours. Only active staff can be booked. Deleting a service needs typed confirmation; appointments already booked keep their time.
- **Abuse:** a hidden field drops bots, and each visitor can send 5 bookings a minute, with 60 an hour in total. The legacy page used reCAPTCHA instead; it had no rate limit and did not re-check the time on submit.
- Not ported: the US time zone picker (everything is Eastern), the .ics download, the 60-minute reminder email to the visitor, and customer requests to reschedule (they cancel and book again). Prices are shown only, as in the legacy setup where nobody paid at booking.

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

Reminders can be set on any lead, customer, project or task the user can see, for themselves, a teammate or several people who can also see the record. Each person gets a reminder of their own, so one person ticking it off doesn't close it for the others. The API takes `assignee_ids` (or a single `user_id`) and refuses the whole request, naming who, when someone can't see the record. **Reminders** (`/admin/reminders`) lists open reminders grouped into due now, later today and coming up, plus a Done view.

The scheduler runs `crm:send-reminders` on every run of the server's cron job (about every 15 minutes on Bluehost, so a reminder can arrive up to 15 minutes after its time). Each due reminder becomes one bell notification; each reminder is claimed in a locked transaction, so overlapping runs never notify twice. Changing a reminder's time re-arms it. Reminders are in-app only for now; email delivery is separate work.

## Daily alarms

**My alarms** (`/admin/alarms`) replaces the old CRM's task alarms. Each staff member keeps their own repeating alarms: what to remember, a time of day, the weekdays, a time zone (New York by default), a sound (chime, bell, beep or none, made in the browser, or **your own sound**: after adding an alarm, open it and upload an MP3, WAV, M4A or OGG clip up to 3 MB, such as a spoken reminder; **Remove** deletes the clip and the alarm goes back to the chime), an optional task it is about, an optional note, and whether to also email. Up to 50 per person.

- Access: owner only, administrators included (`/api/v1/alarms`, staff only; another person's alarm answers 404).
- Ringing: `crm:fire-alarms` runs on every run of the server's cron job (about every 15 minutes on Bluehost, so an alarm can ring up to 15 minutes late). A due alarm adds a bell notice ("Alarm: …", linking to its task or to My alarms), emails only when the alarm asks for it, and works out the next ring. A ring missed by more than an hour (the server was down) is skipped, not sent late.
- In open pages: the bell feed (`GET /api/v1/notifications`, every minute) carries alarms that rang in the last 30 minutes and weren't dismissed. They show as a card in the corner of every staff page with **Snooze 10 min** and **Dismiss**, and play the sound once per ring in that tab. Browsers can block sound until the page has been clicked once. Unlike the old CRM, the bell notice and email arrive even when no CRM page is open.
- Own sounds are stored privately (`alarm-sounds/` in private storage) and only the alarm's owner can play them (`GET /api/v1/alarms/{id}/audio`, through `/alarm-audio/{id}` in the app). If the clip can't play, the chime plays instead. Deleting the alarm deletes its clip.
- Import: `--only=alarms` brings the old task alarms (`tblscdr_tasks`) to their staff member. Daily and weekly ones come across with their weekdays, time, time zone, instructions as the note, and email choice; every-15-days, every-N-days and monthly ones are listed in the report to set up by hand. Their spoken clips are copied from `media/Alarms/` in the `--media` copy.
- Snooze rings again 5 to 60 minutes later; the regular schedule carries on after it. Turning an alarm off clears its next ring.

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

The booking page adds `booking_services`, `booking_service_staff`, `booking_hours`, `booking_page_settings` and six appointment columns; run `crm:import-legacy --only=booking --only=visits` to bring the Appointly services, hours and page bookings, then turn the page on under **Calendar → Booking page** at cutover.

Run `php artisan migrate` (adds `appointments`, `appointment_attendees`, `reminders`, `call_logs`, `record_notes` and `crm_notifications`; crew jobs add `appointment_updates` and two appointment columns). Reminders need the Laravel scheduler, so the server needs the cron entry `* * * * * php /path/to/artisan schedule:run`, which also runs the daily recurring-invoice job.
