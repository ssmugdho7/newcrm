# CRM architecture and staging

## Application boundaries

```mermaid
flowchart LR
  Browser -->|"HTTPS, same-origin pages and form actions"| Next["Next.js on Netlify"]
  Next -->|"HTTPS, versioned JSON API and bearer token"| API["Laravel on Bluehost"]
  API -->|"Migrations and scoped queries"| DB["Dedicated MySQL database"]
```

Laravel is the source of truth for identity, ownership, status and writes. The browser uses a host-only HTTP-only cookie. Next.js reads it on the server and forwards the short-lived Sanctum token to Laravel. Hosted cookies use HTTPS, the API transport must use HTTPS, and write requests originate from the Next.js app. Personalized responses and API fetches are excluded from shared caches.

Start with two deployable apps in one repository. Keep lead, sales, project, support and other workflow rules in Laravel. Next.js route groups and components organize surfaces by audience. Add paginated queries and indexes alongside each module's access paths. Manage change through versioned migrations and API resource shapes. Keep side effects behind an application boundary when those workflows are added, with explicit retry and deduplication rules.

The first release keeps one lead status and source with a many-to-many staff assignment. The legacy primary assignee, configurable lookups, public lead visibility and reassignment notifications are parity items. The customer account and its contacts are separate in the data model. The starter scopes projects to the account, while production migration also needs the legacy per-contact project capability gate.

## Staging before cutover

1. Create an isolated Bluehost API staging subdomain and schema. Confirm PHP 8.3+ on both CLI and web, required extensions, MySQL version and access, TLS, writable Laravel directories, Apache bearer forwarding, and access to scheduled jobs.
2. Point its document root to `backend/public`. Set production-safe settings and a dedicated database user in the backend environment. Keep demo seeding disabled. Follow the [backend runbook](../backend/README.md) for dependency install, migrations, caches and scheduler.
3. Create a Netlify staging project with `frontend` as its root, Node.js 22 and server-side `CRM_API_ORIGIN` set to the staging HTTPS API. Use Next.js server rendering. Set preview and production environment values separately.
4. Verify TLS, Laravel `/up`, a real authenticated API read from Netlify, cookie flags, submission and persistence of a lead, access isolation and logout. Establish real account provisioning and recovery before inviting users.
5. Back up both systems and rehearse a read-only export into staging. Use legacy-to-new ID maps and reconciliation totals. Require sign-off on roles, record counts, links and automation side effects before directing production traffic to the rebuild.

The local app uses demo accounts, a separate database and a loopback API. The [hosted staging guide](netlify-bluehost.md) records the deployed Netlify and Bluehost environments.

## Migration order

| Increment | Acceptance criteria |
| --- | --- |
| Identity and leads | Map active staff, contact capabilities, statuses, sources and additional/primary assignees. Verify list, count, update, search, import and notifications match approved visibility. Establish invitation, reset and account disable paths. |
| Customer and project basics | Import accounts and contacts with stable IDs. Add scoped customer editing, project detail and membership, then tasks. Verify per-contact visibility and file access with separate customer accounts. |
| Sales and billing | Port sales document numbering, signatures, totals and money states. Reconcile conversion, taxes, deposits, payments and statements in a sandbox before enabling payments. |
| Communications and extensions | Port files, cloud-provider links, support, reminders and custom modules by business priority. Verify recipient, timezone, queue retry, event deduplication and audit requirements. |

Read the [legacy map](legacy-crm-map.md) for source evidence and more detailed parity gates.

Hosting references: [Next.js on Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/), [Next.js deployment](https://nextjs.org/docs/app/getting-started/deploying), [Laravel deployment](https://laravel.com/docs/13.x/deployment) and [Bluehost PHP versions](https://www.bluehost.com/help/article/adding-handlers-to-change-your-php-version).
