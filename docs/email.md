# Email

The rebuild sends email through Laravel's mailer. Every message is queued after the database change commits, so a failed send never undoes the change, and the queue retries three times.

## Delivery setup

- Set `MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS` and `MAIL_FROM_NAME` in the server `.env`. Never commit them.
- A Bluehost cron job must run `php ~/newcrm-api/current/artisan schedule:run` every minute. The schedule works the queue (`queue:work --stop-when-empty --max-time=50 --tries=3`), so no long-running worker is needed. **As of 11 December 2026 this cron job is not set up**: the owner chose to start it on switch-over day, so nothing runs twice alongside the legacy CRM. Until then, queued email (alerts, document, ticket and booking emails) waits in the `jobs` table and leaves once the cron starts. Password reset email and `crm:mail-test` don't use the queue, so they already go out.
- Links in email point to `CRM_FRONTEND_URL`.

### Turning email on

1. Pick the mailbox the CRM sends from, for example a `crm@` or `noreply@` address on the company domain. A Bluehost mailbox works: its SMTP host is `mail.<domain>` on port 465 (SSL), and the username is the full address.
2. Put the values in the server `.env` (`~/newcrm-api/.env`) yourself, through SSH or Bluehost's File Manager. Never send the password in chat or commit it:

   ```
   MAIL_MAILER=smtp
   MAIL_HOST=mail.example.com
   MAIL_PORT=465
   MAIL_SCHEME=smtps
   MAIL_USERNAME=crm@example.com
   MAIL_PASSWORD=...
   MAIL_FROM_ADDRESS=crm@example.com
   MAIL_FROM_NAME="Smart Choice"
   ```

   For port 587 with STARTTLS, use `MAIL_PORT=587` and leave `MAIL_SCHEME` out.
3. Run `php artisan config:cache` in `~/newcrm-api/current`, then `php artisan crm:mail-test you@example.com`. The command sends one email straight away and prints the host and sender (never the password), or the error from the mail server.
4. Add `* * * * * /opt/cpanel/ea-php83/root/usr/bin/php ~/newcrm-api/current/artisan schedule:run` to the Bluehost cron jobs on switch-over day, because queued email only leaves when the schedule works the queue. The cron entry already on that account belongs to another app.
5. Optional: `CRM_OVERDUE_REMINDERS=true` turns on overdue invoice reminders. Leave it off until the team has moved over, so customers aren't reminded about invoices the old CRM already chased.

## What is sent

| Event | Who receives it | Rule |
| --- | --- | --- |
| Staff alert (task assigned, mention, new ticket, customer reply, and other bell messages) | The staff member the bell message is for | Active account and **Email me my CRM alerts** on. |
| Estimate or invoice published with **Email it to the customer** ticked | The account's contacts | Portal access on, the invoices or estimates right for that kind, email alerts on. |
| **Email to customer** on a published estimate or invoice | Same as above | Staff with `sales.manage`. Answers 409 when nobody qualifies. Limited to 20 a minute. |
| Staff reply on a support ticket | The contact who opened it | Portal access on, the support right, email alerts on. Internal notes are never emailed. |
| New ticket from a customer | Support managers (`support.manage`) | Bell message plus email. |
| Customer reply on a ticket | The assignee, or the support managers when unassigned | Bell message plus email. |
| Overdue invoice reminder | The invoice contacts, as above | Off unless `CRM_OVERDUE_REMINDERS=true`. Daily at 09:00, at most once every `CRM_OVERDUE_REMINDER_DAYS` (default 7) per invoice. |

Document emails link to the public `/invoice/{id}/{hash}` or `/estimate/{id}/{hash}` page, so customers can open them without signing in, as in the legacy CRM. `sales_documents.last_emailed_at` and `last_reminded_at` record the last send.

Each person turns email alerts off on their profile page (`users.email_notifications`). Password reset and invitation emails are always sent.
