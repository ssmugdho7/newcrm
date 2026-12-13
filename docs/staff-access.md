# Staff access, sign-in and passwords

## Roles and feature grants

There are two staff roles. **Administrators** can use every feature, plus the workspace settings: Staff, Custom fields, Email wording, Add-ons, Appearance, Hosting and Trash restore. **Staff** can use the shared workspace (overview, their own leads, projects they're on, their tasks and tickets) and any feature an administrator grants them on the Staff page.

| Grant | What it unlocks |
| --- | --- |
| `leads.view_all` | See and update every lead, not only their own or assigned ones |
| `leads.delete` | Move leads to Trash |
| `customers.manage` | Create and edit customer accounts and contacts, convert leads |
| `projects.manage` | See every project; create, edit or delete projects, milestones and tasks |
| `support.manage` | See every ticket, reassign and delete tickets |
| `files.manage` | Upload, share and remove files for any customer |
| `sales.view` | Read-only sales and finance: estimates, invoices, credit notes, contracts and proposals, expenses, their attachments and PDFs, finance reports and sales settings. No changes |
| `sales.manage` | Estimates, invoices, payments, expenses and finance reports. Includes `sales.view` |
| `purchasing.view` | Read-only purchasing: subcontractors, suppliers, their documents and purchase orders. No changes |
| `purchasing.manage` | Subcontractors, suppliers and purchase orders. Includes `purchasing.view` |
| `knowledge_base.view` | Read every [knowledge base](knowledge-base.md) article, including staff-only ones and drafts |
| `knowledge_base.manage` | Write, edit, hide and delete articles and groups. Includes `knowledge_base.view` |
| `training.manage` | See every [training](training-manuals.md) book and draft; write, edit and delete books and articles, and choose who reads each book. Other staff read the books shared with them without a grant |
| `accounting.view` | Read-only [accounting books](accounting.md): chart of accounts, journal, reports and settings |
| `accounting.manage` | Accounts, journal entries, transfers and posting settings. Includes `accounting.view` |
| `time_off.approve` | See every [time off](team-and-payroll.md#time-off) request and approve or decline other people's. Every staff member can ask for time off without a grant |
| `appointments.manage` | See and change everyone's appointments, not only the ones they booked or attend |

The catalog lives in `backend/app/Support/Permissions.php`. Each key is a Laravel Gate, so controllers call `Gate::authorize(Permissions::SALES_MANAGE)` and the frontend guards pages with `requirePermission("sales.manage")` and hides links with `can(user, ...)`. The API is always the real check; the frontend only hides what would be refused.

**See-only grants.** `sales.view`, `purchasing.view`, `knowledge_base.view` and `accounting.view` suit a bookkeeper or an office helper who looks things up. Reads (lists, details, PDFs, file downloads, reports) check the view grant; every write still checks the manage grant, so the API refuses changes even if a form were shown. Pages hide New buttons, payments, edit forms, upload and remove for them, and show expense and vendor details as disabled fields. A manage grant implies its view grant (`Permissions::IMPLIED_BY`), so `auth/me` lists both, while the Staff page shows only what was ticked; ticking both keeps just manage. Run `php artisan test --filter=ViewOnlyAccessTest` in `backend/`: it walks every staff route of those controllers and expects reads to open and writes to be refused.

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

## Sign in with Google

Staff and customer contacts who already have an account can use **Continue with Google** on either sign-in page. This replaces the legacy `sc_social_login` module.

- Google never creates accounts. Its verified email must match an active account in that workspace (staff or customer). Otherwise the page says no account uses that address.
- At the first Google sign-in, the account saves Google's stable account id (`users.google_sub`). After that only that Google account signs in, even if its email changes, and a different Google account with the same email is refused.
- Staff with two-step sign-in still enter their code after Google.
- The Next.js server starts the redirect with a one-time `state` and a PKCE verifier in an httpOnly cookie. Google returns to `/auth/google/callback`, which checks the state and sends the code to `POST /api/v1/auth/google`. Only the API holds the client secret. It exchanges the code, reads the verified email and starts the session.

### Setup (owner, once)

1. In Google Cloud Console → APIs & Services → Credentials, create an **OAuth client ID** of type **Web application**.
2. Add the authorized redirect URI `https://<frontend site>/auth/google/callback`. It must equal `CRM_FRONTEND_URL` + `/auth/google/callback`.
3. On the OAuth consent screen, publish the app (External) with the scopes `openid`, `email` and `profile`.
4. Put `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server `~/newcrm-api/.env` and run `php artisan config:cache`.
5. In Netlify's environment, set `GOOGLE_CLIENT_ID` (the same id, no secret) and `CRM_SITE_URL` (the site URL, same as `CRM_FRONTEND_URL`), then redeploy.

Never paste the client secret into chat, an issue or the repository. With either value missing, the button stays hidden and the API answers 503.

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
| POST | `/api/v1/auth/google` | anyone with a Google code, rate limited |
| POST, DELETE | `/api/v1/auth/two-factor`, POST `/auth/two-factor/confirm`, `/auth/two-factor/recovery-codes` | staff, for their own account |
| DELETE | `/api/v1/staff-members/{id}/two-factor` | administrators, for another staff member |
