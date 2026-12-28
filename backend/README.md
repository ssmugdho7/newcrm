# Smart Choice CRM API

Laravel 13 and MySQL own credentials, access control, and CRM records. It also serves the screens: `npm run build` in the sibling `frontend` directory puts them into `public/frontend`, and `routes/pages.php` answers their addresses. In the browser the session is an HttpOnly cookie (`app/Support/Browser/SessionCookies.php`), which counts only together with the header our own pages send.

## Run locally

Install PHP 8.3 or later with PDO MySQL, Composer, and a running MySQL server. Create a dedicated database and a user with access to that database. The supplied local installation uses `smart_choice_crm_local`. Keep the legacy CRM database separate.

```sh
composer install
cp .env.example .env
# Set DB_DATABASE, DB_USERNAME and DB_PASSWORD for the local CRM database.
php artisan key:generate
php artisan migrate
php artisan serve --host=127.0.0.1 --port=8000
```

Use an existing `.env` if the project is already configured. Set `CRM_DEMO_DATA=true` in that file and run `php artisan db:seed` for the synthetic workspace. The seeder requires `APP_ENV=local` and leaves previously seeded rows intact.

| Demo workspace | Email |
| --- | --- |
| Staff administrator | `admin@smartchoice.test` |
| Staff member | `staff@smartchoice.test` |
| Customer | `customer@smartchoice.test` |
| Customer site contact (projects and support only) | `site@smartchoice.test` |

The synthetic demo password for all three is `SmartChoice-demo-2026!`. These identities are for the local workspace.

## API overview

All routes below start with `/api/v1`. Use JSON for inputs and send `Authorization: Bearer <token>` on protected requests. Sanctum stores a hash of each token. Tokens expire after eight hours. Logout revokes the current token.

| Method and path | Access and behavior |
| --- | --- |
| `POST /auth/login` | Accepts `email`, `password` and `area` (`staff` or `customer`). Returns `{token, user}`. |
| `GET /auth/me` and `POST /auth/logout` | Reads the current identity and revokes the current token, respectively. |
| `GET /dashboard` | Staff lead counts and five recent leads, subject to the same visibility rules as the lead list. |
| `GET /leads` | Staff lead list. Supports `q`, `status`, and `page`. Returns 15 records per page. |
| `POST /leads` | Creates a lead with one status and source, plus optional staff assignees. |
| `PATCH /leads/{lead}` | Updates the status of a visible lead. |
| `GET /staff` | Staff directory of assignable user IDs and display names. |
| `GET /portal/projects` | Read-only projects belonging to the signed-in customer's account. Supports `page`. |

Admins see all leads. Other staff see leads they created or were assigned. Customers share project visibility with other contacts on the same customer account. The authenticated user's account determines the query scope.

Lead statuses are `new`, `contacted`, `qualified`, `won`, and `lost`. Lead sources are `referral`, `website`, `phone`, and `other`. These are starter values to map against the legacy lookup tables before importing production records.

## Verify

```sh
composer test
vendor/bin/pint --test
composer audit
```

The default tests use SQLite in memory. To exercise MySQL, create a separate `smart_choice_crm_testing` schema and a user scoped to it. Create an ignored `.env.testing` with those credentials, `DB_CONNECTION=mysql`, `DB_HOST=127.0.0.1` and `APP_ENV=testing`. Run `php artisan key:generate --env=testing`, then:

```sh
DB_CONNECTION=mysql DB_DATABASE=smart_choice_crm_testing php artisan test
```

Tests reject other database targets before refreshing the schema.

## Bluehost preparation

Set the API subdomain's document root to `backend/public`. Confirm PHP 8.3 or later for both HTTP and CLI, required extensions, TLS, MySQL access, and Apache forwarding of the Authorization header. The provided `public/.htaccess` includes a rule that preserves that header. Use credentials dedicated to the new CRM and keep `.env` outside the document root.

Install with `composer install --no-dev --prefer-dist --optimize-autoloader`. Set `APP_ENV=production`, `APP_DEBUG=false`, and keep demo data disabled. Generate the production app key once and retain it across releases. With an approved database and backup, apply `php artisan migrate --force` and `php artisan optimize`. Configure the hosting scheduler to call `php artisan schedule:run` as the application user. The registered jobs prune expired tokens daily, send overdue invoice reminders at 09:00 when `CRM_OVERDUE_REMINDERS=true`, and work the database mail queue every minute (`queue:work --stop-when-empty`), so a single cron line `* * * * * php artisan schedule:run` is enough. Set `MAIL_MAILER=smtp` and the `MAIL_*` values for the sending mailbox in the server `.env`; with `MAIL_MAILER=log` nothing leaves the server. See [email](../docs/email.md).

Verify `GET /up` and a real authorized staging request through the frontend. The health route checks that Laravel boots. It does not confirm MySQL connectivity or the full sign-in flow.

References: [Laravel deployment](https://laravel.com/docs/13.x/deployment) and [Sanctum API tokens](https://laravel.com/docs/13.x/sanctum).
