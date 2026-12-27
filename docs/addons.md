# Add-ons and integrations

Open **Settings → Add-ons and connections** (`/admin/addons`) as a CRM administrator. The page has two lists: **Services** to connect and **Optional features** to install. Every card says what you get and what changes if you disconnect or uninstall it. A line at the top counts the connected services and installed features. The old `/admin/sc_addons` path opens the new page.

## Services

| Service | Keys | Check | Settings page |
| --- | --- | --- | --- |
| Phone calls and texts (Twilio) | Account SID, auth token, business number | Reads the account, finds the number in it, says separately whether its calls and its texts already come to this CRM | Phone settings |
| Telegram alerts | Bot token | Telegram `getMe` | Telegram alerts |
| Google roof data for Solar | API key (Solar and Geocoding APIs) | Geocodes a fixed address, then asks the Solar API for that roof | Solar settings |
| Card payments (Square) | Mode (test or live), application ID, location ID, access token, webhook signature key (optional) | Reads the location | Sales settings |
| Sign in with Google | Client ID, client secret | Sends Google a made-up sign-in code and reads why it is refused | — |
| Facebook lead ads | App secret, verify token, page access token | Reads the page, with proof that the app secret belongs to the token's app | Web forms |
| AI assistant (Claude) | API key, answers (best or lowest cost) | Looks the chosen model up, which is free. It can't tell whether the account has credit left | [Help assistant](help-assistant.md), [Voice commands](voice-commands.md) |
| Bank feeds (Plaid) | Mode (live or test), client ID, secret | Reads one bank from Plaid's list | [Bank feeds](accounting.md#bank-feeds) |

Each card also says what the service costs and, once connected, the next step (for example, point the Twilio number's call and message addresses at the CRM).

**Connect** opens numbered steps: a link to where the keys are on the service's own site, any address to paste there (the Twilio call and message addresses, the Square and Facebook webhook addresses, the Google redirect address), then the key fields with a line on where to find each one. **Save and test** checks the format of each key, then asks the service whether it accepts them **before saving**. Keys the service turns down are not saved, and the card says why. If the service can't be reached, the keys are saved and the card says the check couldn't run (press **Test connection** later). Square test-mode keys in live mode, or the other way round, are caught before anything is sent. Keys are saved encrypted with `APP_KEY` in `integration_credentials`. Secret keys are never sent back to the browser: a saved one shows as saved, and leaving its field blank keeps it. **Disconnect** (typed `DELETE`) erases the keys saved on this page. Plaid's keys can't be removed, or changed to another Plaid account or mode, while banks are connected (422): each bank has to be disconnected first, or Plaid would keep charging for it.

Saving or removing keys also asks for the administrator's own CRM password (`current_password`), so a computer left signed in isn't enough to change them. A wrong password is refused before anything is sent to the service, and is logged. An imported admin who hasn't signed in with a password yet can use their old CRM password.

**Warnings at the top:** the page says when the server's cron job hasn't run in 20 minutes (Bluehost runs it about every 15) (with the command to add, and a reminder to wait until the old CRM's own job is off) and when the server has no way to send email. The scheduler stamps the cache every minute. A check takes at most 6 seconds, because the page waits 8 for an answer. If the page gives up first, it says the keys may or may not be saved.

**Daily check:** `crm:check-integrations` runs every day at 8 AM New York time (needs the scheduler cron). It asks each connected service whether it still accepts its keys. When a service turns them down, or can't be reached two days running, every active administrator gets a bell notice "… stopped working" (and an email, unless they turned emails off), at most once a week per service while it stays broken. The card shows the latest answer ("Checked Dec 21: working", or "Not working since …" with the reason). **Test connection** updates that line too, without sending notices. The history is kept in `crm_settings` key `integration_checks` and cleared when the keys are saved again or removed.

A service saved here uses only the keys saved here, so keys from two accounts never mix: to take over a service set in the server `.env` (`TWILIO_*`, `TELEGRAM_BOT_TOKEN`, `GOOGLE_SOLAR_API_KEY`, `SQUARE_*`, `GOOGLE_CLIENT_*`, `FACEBOOK_*`, `PLAID_*`), type in all of its keys. A service with nothing saved here still uses the `.env` and its keys show as "Set in the server settings file". After a disconnect, the `.env` applies again. Saved keys are read from the database when needed and never copied into Laravel's config, so `php artisan config:cache` doesn't write them to a plain file. If a saved row can't be decrypted (for example after `APP_KEY` changed), that service counts as not connected and the error is logged; the rest of the CRM keeps working. The Google client ID for the sign-in button comes from the frontend's `GOOGLE_CLIENT_ID` or, when it is set here, from `GET /api/v1/public/google-sign-in` (the ID is public; the secret is not). Saving and removing keys is logged with who did it, never the values. API: `GET /api/v1/integrations`, `PUT /api/v1/integrations/{service}` (20 a minute; needs `current_password`; answers with the saved service and the check result, or a 422 on `keys` when the service refused them), `POST /api/v1/integrations/{service}/test` (10 a minute), `DELETE /api/v1/integrations/{service}` (needs `confirmation: DELETE` and `current_password`), all administrators only.

## Optional features

| Module | Setup | What installation adds |
| --- | --- | --- |
| Quick resources | Configure the title, introduction and up to two HTTPS links | A staff resources page and sidebar link |
| Workspace notice | Configure the title, message and style | A notice on the staff overview |
| Customer sign-up | Optional note shown on the sign-up page (up to 300 characters) | A **Create an account** link on the customer sign-in page and the `/register` page ([how it works](customer-accounts.md#online-sign-up)) |
| Bluehost mail tools | Enter cPanel username and API token, then select **Verify and install** | The Hosting workspace for mailboxes, forwarders and domains |
| Bluehost cPanel connection | Installed automatically by Bluehost mail tools | The cPanel connection required by the mail tools |

Bluehost setup verifies the credentials with a read-only hosted-domain request before writing anything. It then saves the encrypted token and activates the module and its dependencies in one transaction. Use **Test connection** to verify saved credentials. The API token is write-only in the CRM. The API and sidebar restrict Hosting to administrators with the module installed. See [Hosting setup](hosting-management.md).

The catalogue shows which dependencies are installed and which add-ons need them. Uninstall uses the typed confirmation `DELETE`. The CRM blocks uninstalling a dependency while an installed module needs it. Uninstalling the parent stops its features and preserves settings. An unused dependency can then be removed separately. Bluehost mailboxes and forwarding remain on Bluehost. Use **Disconnect** in Hosting to erase saved credentials and revoke the token in cPanel if it should no longer be usable.

Add reviewed module code and a manifest to a normal deployment. Define dependencies in `AddonRegistry.php`, put authorization and activation checks at each runtime entry point, and validate fields in Laravel. Paid and provider-specific legacy integrations need an actual port before they appear in this catalogue.
