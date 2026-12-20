# Add-ons and integrations

Open **Admin → Add-ons** (`/admin/addons`) as a CRM administrator. The page has two lists: **Services** to connect and **Optional features** to install. Every card says what you get and what changes if you disconnect or uninstall it. A line at the top counts the connected services and installed features. The old `/admin/sc_addons` path opens the new page.

## Services

| Service | Keys | Check | Settings page |
| --- | --- | --- | --- |
| Phone calls and texts (Twilio) | Account SID, auth token, business number | Reads the Twilio account | Phone settings |
| Telegram alerts | Bot token | Telegram `getMe` | Telegram alerts |
| Google roof data for Solar | API key (Solar and Geocoding APIs) | Geocodes a fixed address | Solar settings |
| Card payments (Square) | Mode (test or live), application ID, location ID, access token, webhook signature key (optional) | Reads the location | Sales settings |
| Sign in with Google | Client ID, client secret | None (try it on the sign-in page) | — |
| Facebook lead ads | App secret, verify token, page access token | Reads the page | Web forms |

**Connect** opens numbered steps: a link to where the keys are on the service's own site, any address to paste there (the Square and Facebook webhook addresses, the Google redirect address), then the key fields with a line on where to find each one. **Save and test** checks the format of each key, saves them and asks the service whether it accepts them. The answer shows on the card ("Connected to the bot @…", or why it was refused). Keys are saved encrypted with `APP_KEY` in `integration_credentials`. Secret keys are never sent back to the browser: a saved one shows as saved, and leaving its field blank keeps it. **Disconnect** (typed `DELETE`) erases the keys saved on this page.

A key saved here takes the place of the same key in the server `.env` (`TWILIO_*`, `TELEGRAM_BOT_TOKEN`, `GOOGLE_SOLAR_API_KEY`, `SQUARE_*`, `GOOGLE_CLIENT_*`, `FACEBOOK_*`). Keys only in the `.env` still work and show as "Set in the server settings file". After a disconnect, any `.env` value applies again. The Google client ID for the sign-in button comes from the frontend's `GOOGLE_CLIENT_ID` or, when it is set here, from `GET /api/v1/public/google-sign-in` (the ID is public; the secret is not). Saving and removing keys is logged with who did it, never the values. API: `GET /api/v1/integrations`, `PUT /api/v1/integrations/{service}` (20 a minute), `POST /api/v1/integrations/{service}/test` (10 a minute), `DELETE /api/v1/integrations/{service}`, all administrators only.

## Optional features

| Module | Setup | What installation adds |
| --- | --- | --- |
| Quick resources | Configure the title, introduction and up to two HTTPS links | A staff resources page and sidebar link |
| Workspace notice | Configure the title, message and style | A notice on the staff overview |
| Bluehost mail tools | Enter cPanel username and API token, then select **Verify and install** | The Hosting workspace for mailboxes, forwarders and domains |
| Bluehost cPanel connection | Installed automatically by Bluehost mail tools | The cPanel connection required by the mail tools |

Bluehost setup verifies the credentials with a read-only hosted-domain request before writing anything. It then saves the encrypted token and activates the module and its dependencies in one transaction. Use **Test connection** to verify saved credentials. The API token is write-only in the CRM. The API and sidebar restrict Hosting to administrators with the module installed. See [Hosting setup](hosting-management.md).

The catalogue shows which dependencies are installed and which add-ons need them. Uninstall uses the typed confirmation `DELETE`. The CRM blocks uninstalling a dependency while an installed module needs it. Uninstalling the parent stops its features and preserves settings. An unused dependency can then be removed separately. Bluehost mailboxes and forwarding remain on Bluehost. Use **Disconnect** in Hosting to erase saved credentials and revoke the token in cPanel if it should no longer be usable.

Add reviewed module code and a manifest to a normal deployment. Define dependencies in `AddonRegistry.php`, put authorization and activation checks at each runtime entry point, and validate fields in Laravel. Paid and provider-specific legacy integrations need an actual port before they appear in this catalogue.
