# Staff access, sign-in and passwords

## Roles and feature grants

There are two staff roles. **Administrators** can use every feature, plus the workspace settings: Staff, Add-ons, Appearance, Hosting and Trash restore. **Staff** can use the shared workspace (overview, their own leads, projects they're on, their tasks and tickets) and any feature an administrator grants them on the Staff page.

| Grant | What it unlocks |
| --- | --- |
| `leads.view_all` | See and update every lead, not only their own or assigned ones |
| `leads.delete` | Move leads to Trash |
| `customers.manage` | Create and edit customer accounts and contacts, convert leads |
| `projects.manage` | See every project; create, edit or delete projects, milestones and tasks |
| `support.manage` | See every ticket, reassign and delete tickets |
| `files.manage` | Upload, share and remove files for any customer |
| `sales.manage` | Estimates, invoices, payments, expenses and finance reports |
| `appointments.manage` | See and change everyone's appointments, not only the ones they booked or attend |

The catalog lives in `backend/app/Support/Permissions.php`. Each key is a Laravel Gate, so controllers call `Gate::authorize(Permissions::SALES_MANAGE)` and the frontend guards pages with `requirePermission("sales.manage")` and hides links with `can(user, ...)`. The API is always the real check; the frontend only hides what would be refused.

To add a grant: add the constant and catalog entry, use it in the controller and any query scope, add it to `permissions` in `frontend/src/lib/crm.ts`, and set `access` on its nav link in `frontend/src/components/shell/nav.ts`.

## Safeguards

- Administrators can't demote or deactivate themselves, and the last active administrator can't be removed.
- Deactivating someone deletes their tokens at once and blocks sign-in and password resets. Disabled staff drop out of assignee pickers.
- Customer contacts with portal access turned off are treated the same way.

## Sessions

Normal sign-in lasts 8 hours (`CRM_SESSION_MINUTES`). "Keep me signed in" lasts 30 days (`CRM_REMEMBER_MINUTES`, also Sanctum's upper bound). Changing a password signs out other devices; resetting it signs out everywhere.

## Password links

Forgot password, reset password and staff invites all send a one-time link to `CRM_FRONTEND_URL` + `/admin/reset-password` (staff) or `/reset-password` (customers). Links expire after 60 minutes. The forgot password answer is the same whether or not the account exists, and requests are limited to 30 a minute per IP and 3 a minute per email. Sign-in is limited to 120 attempts a minute per IP and 8 per email.

The IP is the visitor's, not the Netlify server's. The Next.js server forwards it in `X-CRM-Client-IP` together with `X-CRM-Proxy-Secret`, and the API only believes the forwarded IP when the secret matches its own `CRM_PROXY_SECRET` (`ResolveClientIp` middleware). Set the same long random value as `CRM_PROXY_SECRET` in the server `.env` and in Netlify's environment. Without it every visitor shares one bucket, so one person guessing passwords can lock everyone out. Direct callers cannot pick their own IP because they do not know the secret.

Production needs `CRM_FRONTEND_URL` set to the Netlify site and working `MAIL_*` settings in the server `.env`, then `php artisan migrate --force` for the `disabled_at` and `permissions` columns.

## Two-step sign-in

Staff can turn on two-step sign-in from **Your profile**. They enter their password, scan a QR code with any authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and others), and confirm a 6-digit code. Then they get 8 one-time recovery codes. Turning it on signs out their other sessions.

- With it on, `POST /auth/login` returns `{two_factor: true, challenge}` and no token. The challenge is encrypted and lasts 5 minutes. It is tied to the account and its current password, so a password change voids it. The Next.js server keeps it in an httpOnly cookie, so the browser only sees the code form. `POST /auth/two-factor-challenge` with `code` or `recovery_code` then returns the session.
- Codes are standard TOTP (SHA-1, 6 digits, 30 seconds, one step of clock drift). The same code is never accepted twice. Each recovery code works once.
- Each account gets 5 wrong codes per 5 minutes, and each IP 30 tries a minute.
- The secret and recovery codes are encrypted with the app key. Turning it off, or making new recovery codes, needs the current password.
- An administrator can reset another staff member who lost their phone (**Staff → Reset two-step sign-in**, typed confirmation). That also signs them out everywhere. The staff list shows who has it on.
- Customer contacts don't have two-step sign-in yet.
- Imported staff who used Google Authenticator in the legacy CRM (`two_factor_auth_enabled = 2`) keep the same app entry. The importer copies `google_auth_secret`. Legacy email codes (`= 1`) have no equivalent. The import report lists those people so they can set up an app.
- Google sign-in (the legacy `sc_social_login` module) is not built yet. It needs a Google OAuth client for the production domain.

## API

| Method | Path | Who |
| --- | --- | --- |
| POST | `/api/v1/auth/login` (`remember`) | anyone |
| POST | `/api/v1/auth/forgot-password`, `/auth/reset-password` | anyone, rate limited |
| PATCH | `/api/v1/auth/profile` | signed in |
| PUT | `/api/v1/auth/password` | signed in |
| GET, POST | `/api/v1/staff-members` | administrators |
| PATCH | `/api/v1/staff-members/{id}` | administrators |
| POST | `/api/v1/staff-members/{id}/invite` | administrators |
| POST | `/api/v1/auth/two-factor-challenge` | anyone holding a challenge, rate limited |
| POST, DELETE | `/api/v1/auth/two-factor`, POST `/auth/two-factor/confirm`, `/auth/two-factor/recovery-codes` | staff, for their own account |
| DELETE | `/api/v1/staff-members/{id}/two-factor` | administrators, for another staff member |
