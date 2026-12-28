# Smart Choice CRM

The staging release of the Smart Choice CRM rebuild. One Laravel application on Bluehost owns authentication, permissions and business records in MySQL, and serves the React screens of the staff workspace and customer portal as plain files.

| Workspace | Working features |
| --- | --- |
| Staff | Sign in, view pipeline counts and recent leads, search and filter leads, create a lead with one status and source and multiple staff assignees, and update lead status. Administrators see all leads. Staff see the leads they created or were assigned. |
| Staff delivery | Manage customers and contacts, convert leads, create projects and tasks, track checklists, discussion and time, book appointments, set reminders, log calls, publish milestones, handle support tickets, share private files, and publish estimates or invoices. |
| Customer | Sign in and follow published projects, milestones and upcoming visits, submit tickets, upload and download permitted files, and view account documents. |

## Run on this Mac

The local MySQL schema `smart_choice_crm_local` and synthetic demo records are already configured. Open two terminal tabs in this project.

```sh
cd backend
php artisan serve --host=127.0.0.1 --port=8000
```

```sh
cd frontend
npm run dev
```

The second tab builds the screens again after every change; Laravel shows them.

[Staff workspace](http://localhost:8000/admin) · [Customer portal](http://localhost:8000/)

| Demo user | Email |
| --- | --- |
| Administrator | `admin@smartchoice.test` |
| Staff member | `staff@smartchoice.test` |
| Customer | `customer@smartchoice.test` |
| Customer site contact (projects and support only) | `site@smartchoice.test` |

The local demo password is `SmartChoice-demo-2026!` for all three. Use separate browser profiles to keep staff and customer sessions open simultaneously.

For a fresh checkout, follow the [backend setup](backend/README.md), then run `npm ci` and `npm run build` in `frontend`. Use Node.js 22 and PHP 8.3 or later. The app's dependencies are pinned through both lockfiles.

## Grow the rebuild

- [Legacy CRM behavior and migration map](docs/legacy-crm-map.md) traces staff and customer permissions, sales, projects, tasks, files, payments, reminders, scheduling and key modules.
- [Architecture and staging](docs/architecture-and-staging.md) explains the API boundary, proposed hosting setup and migration sequence.
- [Backend README](backend/README.md) includes the API routes, isolated MySQL testing and Bluehost preparation.
- [Collaborating with Claude](docs/collaborating.md) explains how to write a change request, the guardrails and CI checks, and the `build-feature`, `qa` and `deploy` skills.

Run `npm run lint` and `npm run build` in `frontend`. In `backend`, run `composer test` and `vendor/bin/pint --test`. Run `bash ops/check-guardrails.sh` and `bash ops/e2e-local.sh` for the repository guardrails and browser checks. GitHub Actions runs all of these on every pull request. The backend README has the separate MySQL test command. All starter records are synthetic.

## Hosted staging

[Staff workspace](https://app.justsmartchoice.com/admin) · [Customer portal](https://app.justsmartchoice.com/) · [Health](https://app.justsmartchoice.com/up)

See [hosting and administrator setup](docs/hosting.md) for the Bluehost configuration. Read the [parity status](docs/parity-status.md) for legacy behavior still to port.

## Administration

- [Hosting](docs/hosting-management.md) manages cPanel mailboxes and forwarding, and lists hosted domains.
- [Add-ons](docs/addons.md) installs, configures and uninstalls optional modules.
- [Appearance](docs/appearance.md) manages brand copy, shared colors and public theme images.
- [Trash](docs/trash.md) restores leads removed with typed confirmation.
- [Sales and finance](docs/sales-documents.md) covers estimates, invoices, payments, recurring invoices, expenses and reports.
- [Custom fields](docs/custom-fields.md) covers extra details on records, who sees them and their import.
- [Tags](docs/tags.md) covers tags on records other than leads, the list filters and their import.
- [History](docs/history.md) covers the history of leads and sales documents, what is recorded and its import.
- [Email](docs/email.md) covers delivery, what is sent and how administrators change the wording.
- [Scheduling and follow-up](docs/scheduling-and-follow-up.md) covers the calendar, reminders, the notification bell and call logs.
- [Voice commands](docs/voice-commands.md) covers working by voice in English and Spanish, what is never done by voice, and where to add pages and words.
- [Knowledge base](docs/knowledge-base.md) covers help articles, the public help center at the legacy paths and the portal Help page.
- [Announcements](docs/announcements.md) covers notices for staff and customers, dismissing them and who can write them.
- [Team chat](docs/team-chat.md) covers staff messages, groups and files, who can read them, and the import of the legacy chat.
- [Training manuals](docs/training-manuals.md) covers staff training books, who reads each one and the customer guides on the portal Help page.
- [Staff access](docs/staff-access.md) covers roles, per-feature grants, invites, password resets and session length.
- [Design system](docs/design-system.md) explains the tokens, themes, shell, motion and rules for new screens.

## Verified locally

The linter and production build passed. The Laravel suite passed six tests and 68 assertions on both in-memory SQLite and the isolated MySQL test schema. Those checks cover token expiry and revocation, the login rate limit, lead visibility, multi-staff assignment and cross-account project isolation.

A Chromium run against the built frontend and live local MySQL API checked invalid and valid sign-in, two staff assignees, a persisted status change after reload, search and filters, narrow-screen table scrolling, customer-only access and logout. The browser test records were removed from the local demo database.

The admin management checks passed on Chromium with an isolated fixture database. They covered add-on installation, settings, sidebar visibility, uninstall and reinstall, exact confirmation for lead deletion, restoration, theme publication and image removal, administrator access and mobile width. The expanded Laravel suite passed 19 tests and 319 assertions on both SQLite and the dedicated MySQL test schema. cPanel operations were tested against simulated UAPI responses. The signed-in Bluehost dashboard confirmed Manage API Tokens is available for this account. The preview has no connected cPanel token.
