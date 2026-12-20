# Telegram alerts

Short messages posted to Telegram chats by a bot, replacing the old CRM's Telegram add-on (version 2.0.2), which sent about 67 notices for new leads, invoices and payments.

## Who can use it

- Administrators only, at **Management > Telegram alerts** (`/admin/telegram`). The chats receive customer names and amounts, so staff can't change where they go.
- API: `GET/PUT /api/v1/telegram/settings`, `POST /api/v1/telegram/test` (10 a minute), `GET /api/v1/telegram/recent-chats` (10 a minute). All admin only (403 for staff and customers).

## Setup

1. In Telegram, talk to @BotFather, create a bot and copy its token.
2. Paste it under **Add-ons → Telegram alerts → Connect** (it is checked with Telegram and saved encrypted), or put it in the server `.env` as `TELEGRAM_BOT_TOKEN=…` and run `php artisan config:cache`. Never paste it in chat. The page says "Not connected" until it is set, and nothing is sent.
3. Add the bot to the team group (or have each person message the bot), send any message there, then press **Look for chats** and **Use this chat**. Chats seen in the last 24 hours are listed. A chat ID can also be typed: groups and channels start with a minus sign, and a public channel can be named as `@channelname`.
4. Tick the events and save. **Send a test** posts a test message to a saved chat right away and shows Telegram's reason if it refuses (for example "chat not found" when the bot isn't in the group).

Up to 5 chats. Each alert goes to every chat.

## Events

| Event | Sent when | Text |
| --- | --- | --- |
| New lead | Staff add a lead, a web form or a Facebook lead ad creates one (returning leads that are merged don't count; CSV imports don't send) | "New lead: name", how it came in, source |
| Invoice published | An invoice leaves draft (estimates and credit notes don't send) | number, customer, total |
| Payment received | Staff record a payment or a customer pays online by card (applying a credit note doesn't send) | amount, customer, invoice, method |
| New support ticket | A customer opens a ticket in the portal or by email | subject, who |
| Booking request | A customer asks for a visit on the booking page | service, name, time, staff member |
| Job application | Someone applies through the [job application](job-applications.md) | name, position |

Each alert ends with a link to the record in the CRM (`CRM_FRONTEND_URL`). Alerts are plain text, without formatting.

## Side effects and failures

- Alerts are sent after the CRM has answered the person's request, so a slow Telegram never slows down or breaks saving a lead or a payment. Jobs and scheduled commands (Facebook leads, emailed tickets) send straight away.
- A refusal or outage is written to the Laravel log as "Telegram alert not sent" with the chat and Telegram's reason. The token is never logged.
- Settings are stored in `crm_settings` under `telegram`.

## Switch-over

The old CRM keeps sending its own Telegram notices until its cron and module are off. Reuse the old bot token (from the old CRM's Telegram settings) or create a new bot. With the same bot and chats, turn the new alerts on when the old CRM is frozen, or both will post.

## Import from the old CRM

`crm:import-legacy --only=telegram` copies the one chat the old CRM sent notices to (`tbltelegram_info.chat_id`, or the `telegram_chat_default_chat_id` option) as "Old CRM chat", and turns on the notices that were on there: new leads, invoices, payments and (if `telegram_chat_enable_ticket_notice` was on) tickets. Booking requests stay off. Job application alerts are turned on, since the old recruitment form always sent applications to that chat. It only runs while nobody has saved the Telegram page by hand. The bot token is not imported: copy it from the old CRM's Telegram settings into the server `.env` yourself.
