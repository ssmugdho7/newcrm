# Email

The rebuild sends email through Laravel's mailer. Every message is queued after the database change commits, so a failed send never undoes the change, and the queue retries three times.

## Delivery setup

- Set `MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM_ADDRESS` and `MAIL_FROM_NAME` in the server `.env`. Never commit them.
- The hosting cron runs `php artisan schedule:run` every minute. The schedule works the queue (`queue:work --stop-when-empty --max-time=50 --tries=3`), so no long-running worker is needed on Bluehost.
- Links in email point to `CRM_FRONTEND_URL`.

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
