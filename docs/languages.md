# Languages (English and Spanish)

Each person picks English or Spanish, as in the old CRM. The choice covers the **staff workspace**, the **customer portal**, **alerts**, **error messages**, the **emails** they receive, and **estimate, invoice and credit note PDFs**.

## Who picks the language

- **Staff** choose **Language** on their profile (`/admin/profile`). An administrator can also set it when inviting someone and on the person's card on the Staff page.
- **Customers** choose **Language** on their profile in the portal (`/portal/profile`).
- **Staff with customer management** set a contact's **Portal language** on the contact form. Leaving the field out of an API call keeps the contact's current language. New contacts start in English.

Values are `en` and `es`, stored in `users.locale` (default `en`). `PATCH /api/v1/auth/profile`, the staff endpoints (administrators only), contact create and update, and lead conversion accept `locale`. Anything else is a validation error.

## What is translated

Every page of the workspace and the portal, including labels for screen readers, dates (`es-US` month names) and the messages after saving. Amounts stay in US dollars. The [Help chat](help-assistant.md) answers from Spanish guides that name the Spanish buttons.

These stay as they were written, because they belong to the company or to a person: names, titles, notes, messages, articles, document lines, lead statuses and sources, custom fields, accounting account names, call results, and saved text message wording.

These stay in English on purpose:

- pages for people who are not signed in or have no account: sign-in, sign-up, booking, job applications, lead forms, vendor pages and public document links (the solar pages have their own English/Spanish switch);
- agreement and project closeout PDFs;
- automatic texts and Telegram notices, whose wording the company edits;
- the word `DELETE` typed to confirm.

## How it works on the screens

- `frontend/src/lib/i18n.ts` has the translator. The English text is the key, so English pages need no lookup and anything missing falls back to English. Placeholders look like `{name}`.
- The Spanish is in three files under `frontend/src/lib/`: `i18n-es.ts` (portal and shared pieces), `i18n-es-staff.ts` (workspace, sorted), and `i18n-es-api.ts` (labels the API sends, such as permissions and add-ons).
- Client components use `useT()` from `@/components/i18n-provider`. Async server components and Server Actions use `await getT()` from `lib/api.ts`. Components used in both places import `useT` from `#use-t`. Page titles use `translatedTitle("…")`.
- Write whole sentences: `t("{count} open tasks", { count })`, never pieces joined together.
- `npm run i18n:check` (also in CI) fails when a text has no Spanish, when a translation loses a `{placeholder}`, and when a text is shown without `t(…)`.

## How it works in the API

- `SpeakTheReadersLanguage` sets the language of each signed-in request. Laravel's own validation messages are in `backend/lang/es/`.
- The API writes and stores its sentences in English (errors, alerts, history, automatic accounting entries). `App\Support\Phrases` translates them when they are read, from `backend/lang/es/phrases.php`, so old lines are covered and two people can read the same line in two languages. Reword a sentence in the code and its line there must follow.
- Entries people typed themselves are never translated.
- `tests/Feature/SpanishTest.php` fails when an error message, alert or label in the code has no Spanish.

## Emails

Every email goes out in the recipient's language (`User::preferredLocale()`), for customers and staff. An email sent to a bare address uses the language of the account with that address (`User::languageOfEmail()`), or English. Standard Spanish wording is in `EmailTemplates::spanish()` and `backend/lang/es.json`. Administrators edit each language separately on **Email wording** (Spanish is stored under `invoice.sent:es`). If the English wording was customized, edit the Spanish one too: it does not follow.

## PDFs

Estimate, invoice and credit note PDFs print their labels, dates and page numbers in Spanish (`backend/lang/es.json`), like the old CRM, which printed in the customer's language:

- a contact downloading from the portal gets their own language;
- staff and the public document link get the customer's language: Spanish when more of the account's active contacts chose Spanish than English (`CustomerAccount::languageOf`). Staff can force one with `?locale=en` or `?locale=es` on the API.

Line items, titles and notes print as typed.

## Import from the old CRM

`crm:import-legacy` reads `tblstaff.default_language` and `tblclients.default_language` (contacts take their customer's language; the old CRM had no per-contact language). Blank means the old CRM's system language (`tbloptions.active_language`, English). Values starting with `spanish` become `es`; everything else becomes `en`. Re-running the import does not overwrite the language of someone who has already signed in to the rebuild. In the December 2026 copy: 10 customers Spanish, 41 English, 36 blank; 3 staff Spanish. Those three see the workspace in Spanish as soon as this version is live, and can switch back on their profile.

## Not built yet

Spanish contract and proposal PDFs, Spanish automatic texts, Spanish for signed-out visitors (they have no stored choice), and a language on leads (12 Spanish leads in the old CRM).
