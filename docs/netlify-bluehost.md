# Netlify and Bluehost hosting

- Frontend runs as a Next.js server on Netlify. Use `frontend` as the base directory, Node.js 22, and the Netlify Next.js adapter for App Router and Server Actions.
- Set the server-only runtime environment variable `CRM_API_ORIGIN=https://newcrm.justsmartchoice.com` for Netlify Functions and the applicable deploy contexts. Do not upload the local `.env.local`.
- Set `CRM_PROXY_SECRET` on Netlify and in the server `.env` to the same long random value (for example `openssl rand -hex 32`). The frontend then forwards each visitor's IP (Netlify's `x-nf-client-connection-ip` header) so sign-in rate limits apply per visitor.
- Bluehost holds Laravel and MySQL. Use a dedicated schema and database account for this application. Keep `APP_ENV=production`, `APP_DEBUG=false`, and `CRM_DEMO_DATA=false` in production. The original CRM stays at its existing document root and database.
- The web root is `public_html/newcrm`. It contains the public entry point and Apache rules. The application, releases, secrets and persistent state live in `~/newcrm-api`. The `current` link selects the release. Keep the application key and persisted storage across releases.
- Confirm a valid HTTPS certificate before enabling the frontend API connection. Check Laravel health, published appearance, unauthorized routes and authenticated staff/client workflows with provisioned accounts. Keep legacy mail, gateways and customer records disconnected until an approved staging migration.

## Live addresses

- Staff workspace: [app.justsmartchoice.com/admin](https://app.justsmartchoice.com/admin)
- Customer portal: [app.justsmartchoice.com](https://app.justsmartchoice.com/)
- The same site also answers at [smart-choice-crm.netlify.app](https://smart-choice-crm.netlify.app/)
- Backend health: [newcrm.justsmartchoice.com/up](https://newcrm.justsmartchoice.com/up)

The Bluehost virtual host uses PHP 8.3. The MySQL schema is isolated from the legacy CRM. Netlify runs the application through its Next.js adapter and uses the Bluehost HTTPS origin from its environment.

## Create the first permanent administrator

On the Bluehost account's SSH shell, run the following. The command prompts for a password without displaying it and rejects existing email addresses.

```sh
cd ~/newcrm-api/current
/opt/cpanel/ea-php83/root/usr/bin/php artisan crm:create-admin you@example.com --name="Your name"
```

Use the Netlify staff sign-in page after creating the administrator. Temporary verification accounts are separate from administrator provisioning. Never seed the published environment with the shared local demo password.

Subsequent releases can use `bash ops/deploy-bluehost.sh` from the repo root. The script installs locked production dependencies into a separate release, takes a private backup of the isolated database, runs migrations, and switches the `current` link after Laravel loads successfully. Deploy the frontend from `frontend` with a linked Netlify CLI and `npx netlify-cli deploy --prod`. For rollback, review schema compatibility before switching to a previous release.

## Verification on December 4, 2026

The [current Netlify release](https://app.netlify.com/projects/smart-choice-crm/deploys/6b12eeb1e284fd7cb1fdbf36) was tested with Bluehost release `release-20261204-164700`. Chromium verified staff sign-in, protected module access, lead creation and logout. A temporary customer signed in to its own project milestone, opened the estimate published by the admin, uploaded and downloaded a private file, opened support, and was denied access to the staff area. Temporary accounts and records were removed. The MySQL feature suite passed 32 tests and 584 assertions.

The add-on manager was tested with a simulated cPanel provider, including rejection without activation, successful credential verification and automatic dependency installation, connection testing, and uninstall protection. The Bluehost account still needs its own cPanel API token entered through the staging Add-ons page before live mail operations can be tested.
