# Phone and texts (calls and texting through Twilio)

This replaces the old CRM's core Twilio SMS triggers and the Smart Choice Call Center add-on. Everything runs through the business's Twilio number. It stays **off** until the server has Twilio keys. While it is off, the pages still show past calls and texts.

## Turning it on

1. Under **Add-ons → Phone calls and texts (Twilio) → Connect**, paste the Account SID, auth token and business number. They are checked with Twilio and saved encrypted. (Or set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` in the server `~/newcrm-api/.env` and run `php artisan config:cache`.)
2. `TWILIO_WEBHOOK_BASE` is optional. It defaults to `APP_URL` + `/api/v1/public/webhooks/twilio`. Twilio signs every request against this exact URL, so it must be the public address.
3. In the Twilio console, set the number's webhooks (HTTP POST) to the two addresses shown on **Phone settings**:
   - **A message comes in** → `…/sms`
   - **A call comes in** → `…/voice/incoming`

   This takes the number away from the old CRM, so do it on switch-over day.
4. On **Phone settings** (administrators), choose who rings for incoming calls, and set the greeting, voicemail, recording, call results and automatic texts.
5. Give the **Call and text customers** grant (`phone.use`) to the staff who should use the phone. Each of them saves their own phone number on the Phone page.

## Who can do what

| | phone.use grant (and admins) | Other staff | Customers |
| --- | --- | --- | --- |
| Phone page: every conversation and the call list | Yes | No (sent to the overview) | No |
| Send texts and place calls | Yes, when Twilio is on | No | No |
| Colleagues' direct lines on the browser phone | Yes | No | No |
| Texts and calls on a lead or customer page | Yes | Read only, on records they can open | No |
| Play a recording or voicemail | Yes | Only on records they can open, or their own calls | No |
| Phone settings | Administrators only | No | No |

Twilio's webhooks are public routes. A request without a valid `X-Twilio-Signature` for the configured URL gets a 403, and so does every request while Twilio is off.

## Texts

- Staff text from the Phone page (**New text**, or reply in a conversation) or from the Texts panel on a lead or customer. A number is matched to a customer first (account phone or a contact's phone), then to a lead. Numbers are stored in E.164 form.
- Incoming texts land in the conversation for that number. Everyone with the phone grant gets a bell notice (and an email, unless they turned emails off). Opening a conversation marks it read.
- Replying **STOP** (or UNSUBSCRIBE, CANCEL, END, QUIT, STOPALL) blocks texts to that number, both manual and automatic, until it replies **START**. Twilio also enforces this on its side.
- Pictures sent to the number aren't downloaded. The text says how many came, and they stay in Twilio.
- Delivery status (sent, delivered, not delivered) updates from Twilio's status callback.

### Automatic texts

Each automatic text is off until an administrator turns it on and can be reworded. Fields in braces are filled in when the text is sent. Each text goes to the contacts who get the matching email and have a phone number; when none of them has one, it goes to the account's main phone.

| Text | When |
| --- | --- |
| Appointment reminder | Daily at 10 AM New York time, for tomorrow's scheduled visits (`crm:text-appointment-reminders`, once per visit) |
| Estimate sent / Invoice sent | When the estimate or invoice is emailed (on publish with "email the customer", or Email) |
| Overdue invoice reminder | With the overdue reminder email (`CRM_OVERDUE_REMINDERS`) |
| Payment received | When a payment is recorded or paid online by card |
| Contract or proposal sent | When it is sent for signature (to the lead's phone for a lead) |

A failed automatic text never stops the email or the record from saving.

## Calls

- **Placing a call:** press **Call** on a lead, customer or conversation. Twilio rings the staff member's own phone first. When they answer, it dials the customer from the business number, so the customer sees the business number. The call is logged on the record with its result and length.
- **Incoming calls:** the caller hears the greeting, then every chosen person's phone rings at once for the set number of seconds. If nobody answers, the caller can leave a voicemail (up to 3 minutes). Voicemails send a bell notice to the phone grant holders.
- **Recording:** when turned on, answered calls are recorded. Recordings and voicemails play on the Phone page and on the record's Calls panel. The audio is fetched from Twilio through the API, so it stays private.
- **Call results:** after a call, staff pick a result (the list is on Phone settings) and add notes.
- Calls appear on the record's Calls panel next to hand-logged calls.
- **Direct lines:** an administrator can give a staff member a Twilio number of their own (Phone settings, Direct lines). Calls to it ring only that person's phone, without the greeting, then go to voicemail, and the voicemail notice also goes to them. Each number can belong to one person and can't be the business number. Buy the number in the same Twilio account and point its voice webhook at the same "A call comes in" URL.

## Import from the old CRM

`crm:import-legacy --only=phone` (also part of a full run) brings across:

- The active call results (`tblsccc_dispositions`, in their order) and the main text-to-speech greeting and "record calls" choice, but only while nobody has saved Phone settings by hand. A greeting that was an uploaded audio file is listed: type its words in Phone settings.
- Staff direct lines from the staff custom field `staff_twilio_phone_number`.
- Every call in `tblsccc_calls` with its direction, number, status, length, result, notes, subject and the turns of AI agent calls (the agent's instructions are left out), linked to the lead or customer (by the call's own link, otherwise by phone number) and the staff member.
- Recordings (`tblsccc_recordings`): the audio lives at Twilio, so with the Twilio keys set the import copies each one into private storage (`call-recordings/`), and it keeps playing after the old account closes. Without the keys (or in a dry run) only the recording id is kept and the audio plays from Twilio once the keys are set. Run the import with the keys set before closing any Twilio account.
- Texts sent from lead pages by the lead manager add-on (`tbllead_manager_conversation`), marked read.

Missed-call alerts from the lead manager are listed as not imported.

## Not built

The old add-on's AI phone agent, call campaigns and callbacks (the old ones were empty), and picture messages.

## Data

- `text_messages` stores direction, number, body, status, error, trigger, Twilio SID, read time and the lead or customer.
- `phone_opt_outs` stores the numbers that replied STOP.
- `call_logs` gains `provider_sid`, `status`, `duration_seconds`, `disposition`, `recording_sid`, `recording_seconds` and `recording_path` (for imported recordings). Subject and user are now optional, for calls nobody has been linked to yet.
- `users.call_phone` holds each staff member's own number, and `users.direct_number` their direct line (migration `2027_02_10_090000`).
- `appointments.reminder_texted_at` records when the reminder text went out.
- Settings are stored in `crm_settings` under the key `phone`. The migration is `2027_02_08_090000`.

## Browser calling

**Call a teammate** at the top of the browser phone lists every active colleague who has a direct line (Phone settings, Direct lines), and pressing one calls that number. Personal phone numbers are never listed. It comes from `GET /api/v1/phone/staff`, which needs `phone.use`. The colleague sees the business number as the caller. If they don't answer, or their browser phone is off, the call goes to their voicemail.

The phone button shows only when browser calling is set up and the person may use the phone. Staff with `phone.use` and administrators enable Browser phone once in an open CRM tab and allow microphone access. The phone stays mounted across workspace navigation. It supports incoming answer/decline, outgoing calls, mute, hang up and keypad tones. A second tab cannot register while the first holds its browser lock. The tab must remain open.

Set `TWILIO_BROWSER_ENABLED=true` with a dedicated `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` and `TWILIO_APPLICATION_SID` on the server. The TwiML application's VoiceUrl uses HTTP POST to `/api/v1/public/webhooks/twilio/voice/browser`. Account secrets stay server-side. The authenticated browser receives a one-hour identity-scoped Voice token and refreshes it before expiry. Every dial is first validated by the API, including record access, before the signed Twilio webhook can claim the call for that staff identity.

Phone settings chooses the incoming ring group, with at most ten simultaneous browsers. Direct lines target their assigned staff browser. The business number always uses the group even if an old direct-line assignment exists. Unavailable or unanswered browsers fall through to the existing voicemail behavior. Existing forwarding remains available when browser calling is disabled. No personal phone number is required in browser mode. Existing phone access permissions remain in effect.
