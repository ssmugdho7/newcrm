# Announcements

Announcements replace the legacy CRM's announcements (`tblannouncements`, `tbldismissed_announcements`). An administrator writes a short notice for staff, customers or both. Each person sees it until they dismiss it.

## Where people see them

- **Staff**: the newest three undismissed announcements show under the banner on **Overview** (`/admin`). **Workspace → Announcements** (`/admin/announcements`) lists every staff announcement in full, including dismissed ones.
- **Customers**: the same cards show on the portal home (`/portal`). **Read it all** opens `/portal/announcements`, which lists every customer announcement in full.
- Dismissing hides an announcement for that person only. It stays readable on the announcements page, marked as dismissed.

## Access

| Who | Can |
| --- | --- |
| Administrators | Write, edit and delete announcements; see every announcement with its audience and how many people dismissed it. As in the legacy CRM, this isn't a grantable permission. |
| Staff (administrators too) | Read and dismiss announcements shown to staff. |
| Customer contacts | Read and dismiss announcements shown to customers. |

The API enforces this. An announcement that isn't meant for someone answers 404 to them, both when they open it and when they dismiss it. Routes:

| Route | Who |
| --- | --- |
| `GET /api/v1/announcements` (`?unread=1` leaves out dismissed ones) | Signed-in staff and customers: only their own audience's announcements |
| `GET /api/v1/announcements/{id}` | The audience, or an administrator. Administrators also get the audience flags and the dismissal count |
| `POST /api/v1/announcements/{id}/dismiss` | The audience. Dismissing twice is harmless |
| `GET /api/v1/announcements/manage`, `POST /api/v1/announcements`, `PATCH`/`DELETE /api/v1/announcements/{id}` | Administrators |

## Validation and side effects

- A title (up to 191 characters) and a message are required, and at least one of **Staff** or **Customers** must be chosen.
- The message is written in the same editor as help articles. The API cleans it with the same allow-list (`App\Support\SafeHtml`) on every save and import: scripts, styles, event handlers and unsafe links are removed, and external links open in a new tab.
- **Show my name as the author** shows the author's name to readers. The name is stored when the announcement is created, as the legacy CRM did.
- Editing doesn't bring an announcement back for people who already dismissed it. To reach everyone again, publish a new announcement.
- Deleting asks for typed `DELETE`. It removes the announcement and its dismissals, and can't be undone.

## Migration

`php artisan crm:import-legacy --only=announcements` imports announcements with their title, message, audience, "show my name" flag, author name and date. It also imports who dismissed them: the legacy table repeats a dismissal each time someone clicked it, so one dismissal per person is kept. Staff dismissals need the staff step, and customer dismissals need the contacts step. Run staff and contacts first.

In the dry run against the 2026-12-05 export, all 4 announcements were imported. All four were for staff only. The 1,266 legacy dismissal rows became 59 dismissals. One row pointed to a staff member who wasn't imported and was skipped.
