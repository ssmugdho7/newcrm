# CRM architecture and staging

## Application boundaries

```mermaid
flowchart LR
  Browser -->|"HTTPS: pages, files and versioned JSON API on one address"| API["Laravel on Bluehost"]
  API -->|"Migrations and scoped queries"| DB["Dedicated MySQL database"]
```

Laravel is the source of truth for identity, ownership, status and writes. The browser holds the short-lived Sanctum token in a host-only HttpOnly cookie that scripts cannot read. Laravel accepts the cookie only from its own pages (a header no other site can send). Hosted cookies use HTTPS. Personalized responses and API fetches are excluded from shared caches.

There is one application to deploy. Keep lead, sales, project, support and other workflow rules in Laravel. The folders in `frontend/src/app` organize surfaces by audience. Add paginated queries and indexes alongside each module's access paths. Manage change through versioned migrations and API resource shapes. Keep side effects behind an application boundary when those workflows are added, with explicit retry and deduplication rules.

The first release keeps one lead status and source with a many-to-many staff assignment. The legacy primary assignee, configurable lookups, public lead visibility and reassignment notifications are parity items. The customer account and its contacts are separate in the data model. The starter scopes projects to the account, while production migration also needs the legacy per-contact project capability gate.

## Staging before cutover

1. Create an isolated Bluehost API staging subdomain and schema. Confirm PHP 8.3+ on both CLI and web, required extensions, MySQL version and access, TLS, writable Laravel directories, Apache bearer forwarding, and access to scheduled jobs.
2. Point its document root to `backend/public`. Set production-safe settings and a dedicated database user in the backend environment. Keep demo seeding disabled. Follow the [backend runbook](../backend/README.md) for dependency install, migrations, caches and scheduler.
3. Build the screens (`npm run build` in `frontend`, Node.js 22 on your own computer) and upload them with the release.
4. Verify TLS, Laravel `/up`, a real authenticated API read from the browser, cookie flags, submission and persistence of a lead, access isolation and logout. Establish real account provisioning and recovery before inviting users.
5. Back up both systems and rehearse a read-only export into staging. Use legacy-to-new ID maps and reconciliation totals. Require sign-off on roles, record counts, links and automation side effects before directing production traffic to the rebuild.

The local app uses demo accounts, a separate database and a loopback API. The [hosting guide](hosting.md) records the deployed environment.

## Migration order

| Increment | Acceptance criteria |
| --- | --- |
| Identity and leads | Map active staff, contact capabilities, statuses, sources and additional/primary assignees. Verify list, count, update, search, import and notifications match approved visibility. Establish invitation, reset and account disable paths. |
| Customer and project basics | Import accounts and contacts with stable IDs. Add scoped customer editing, project detail and membership, then tasks. Verify per-contact visibility and file access with separate customer accounts. |
| Sales and billing | Port sales document numbering, signatures, totals and money states. Reconcile conversion, taxes, deposits, payments and statements in a sandbox before enabling payments. |
| Communications and extensions | Port files, cloud-provider links, support, reminders and custom modules by business priority. Verify recipient, timezone, queue retry, event deduplication and audit requirements. |

Read the [legacy map](legacy-crm-map.md) for source evidence and more detailed parity gates.

Hosting references: [Laravel deployment](https://laravel.com/docs/13.x/deployment) and [Bluehost PHP versions](https://www.bluehost.com/help/article/adding-handlers-to-change-your-php-version).
