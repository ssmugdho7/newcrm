# Hosting

One Laravel application on Bluehost answers everything: the screens, the files, and the API under `/api/v1`. Bluehost has no Node.js, so the screens are built into plain files before they are uploaded.

- Bluehost holds Laravel and MySQL. Use a dedicated schema and database account for this application. Keep `APP_ENV=production`, `APP_DEBUG=false`, and `CRM_DEMO_DATA=false` in production. The original CRM stays at its existing document root and database.
- The web root is `public_html/newcrm`. It contains the public entry point (`ops/bluehost-index.php`), the Apache rules (`backend/public/.htaccess`) and, in `frontend/`, the files of the screens. The application, releases, secrets and persistent state live in `~/newcrm-api`. The `current` link selects the release. Keep the application key and persisted storage across releases.
- `index.html` and `pages.json` of the build stay in the release, not in the web root. They name the files that belong to it, so the application and its screens change at the same moment, and going back to a release brings its screens back too.
- The server speaks HTTP/1.1: a browser gets at most six files at a time, and people far away wait about 0.3 s for each round. So a page needs about a dozen files, the largest first (`frontend/vite/pages.ts`), and the code of the menu's pages comes in the background after the first one is shown. Look at the number of files before adding another group.
- For up to two minutes after a release some answers still come from the one before, because PHP remembers where `current` pointed. The deploy script waits for that.
- File names in `frontend/assets/` change with their content. Browsers keep them for a year. Every file is there in three forms (as it is, Brotli, gzip), made once by `frontend/scripts/compress.mjs`. Files of old builds go two weeks later, so tabs that are still open go on working.
- Both hosts below point to the same web root. `CRM_FRONTEND_URL` in the server `.env` is the address links in emails use.
- Until December 2026 the screens were a Next.js site on Netlify. It has no part in the CRM any more.

## Live addresses

- Staff workspace: [app.justsmartchoice.com/admin](https://app.justsmartchoice.com/admin)
- Customer portal: [app.justsmartchoice.com](https://app.justsmartchoice.com/)
- Health: [app.justsmartchoice.com/up](https://app.justsmartchoice.com/up)
- `newcrm.justsmartchoice.com` is the same application. Services that call back (texts, calls, payments) may still use it.

## Create the first permanent administrator

On the Bluehost account's SSH shell, run the following. The command prompts for a password without displaying it and rejects existing email addresses.

```sh
cd ~/newcrm-api/current
/opt/cpanel/ea-php83/root/usr/bin/php artisan crm:create-admin you@example.com --name="Your name"
```

Use the staff sign-in page after creating the administrator. Temporary verification accounts are separate from administrator provisioning. Never seed the published environment with the shared local demo password.

Subsequent releases can use `bash ops/deploy-bluehost.sh` from the repo root. The script builds the screens, installs locked production dependencies into a separate release, uploads both, takes a private backup of the isolated database, runs migrations, and switches the `current` link after Laravel loads successfully. For rollback, review schema compatibility before switching to a previous release.
