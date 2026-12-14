# Languages (English and Spanish)

The old CRM let each customer and staff member pick English or Spanish. The rebuild keeps that choice per person and, so far, shows the **customer portal**, **customer emails** and **estimate, invoice and credit note PDFs** in Spanish for people who pick it. Staff screens are still English only.

## Who picks the language

- **Customers** choose **Language** on their profile in the portal (`/portal/profile`). The change applies at once.
- **Staff with customer management** set a contact's **Portal language** on the contact form (customer page, add or edit contact). Leaving the field out of an API call keeps the contact's current language. New contacts start in English.
- Staff can have a language stored (it is imported), but the staff workspace always shows English until it is translated. The staff profile has no language field yet.

Values are `en` and `es`, stored in `users.locale` (default `en`). `PATCH /api/v1/auth/profile` accepts `locale`; contact create and update (`/api/v1/customers/{id}/contacts…`) and lead conversion accept `locale` for the contact. Anything else is a validation error.

## What is translated

Every portal page and the shared pieces it uses: navigation, projects, milestones, site photos and sign-offs, documents and the statement, paying by card, contracts and proposals (signing, declining, comments), files and trash, support tickets, help center and guides, announcements and the profile. Dates use Spanish month names (`es-US`). Amounts stay in US dollars.

What customers or staff wrote (project names, document lines, ticket messages, help articles, announcements) shows as written. Some messages that come straight from the server (for example a Square card decline or a validation message) can still be in English.

## How it works in the code

- `frontend/src/lib/i18n.ts` has the translator. The English text is the key, so English pages need no lookup and anything missing falls back to English. Placeholders look like `{name}`.
- `frontend/src/lib/i18n-es.ts` holds the Spanish. Add an entry for every new `t("…")` text.
- Server components and actions use `await getT()` (from `lib/api.ts`). Shared components take an optional `t` prop that defaults to English, so staff pages are unchanged. Client components use `useT()`; the portal layout wraps pages in `I18nProvider` and sets `lang` on the portal.
- `npm run i18n:check` (also in CI) fails when a `t("…")` text has no Spanish. Labels passed as variables (status names, payment methods) are not found by the check: add those by hand.

## Emails

Notifications go out in the person's language (`User::preferredLocale()`: Spanish only for customers who chose it). The customer emails (invoice, estimate and credit note sent, overdue reminder, ticket answered, password reset) have standard Spanish wording in `EmailTemplates::spanish()`. Administrators edit each language separately on **Email wording** (English / Spanish switch; Spanish wording is stored under the key `invoice.sent:es`). The email frame (button help text, "Saludos,") comes from `backend/lang/es.json`, and due dates read "15 de enero de 2027". Staff invitations and booking emails stay English.

## PDFs

Estimate, invoice and credit note PDFs print their labels, dates and page numbers in Spanish (`backend/lang/es.json`), like the old CRM, which printed in the customer's language:

- a contact downloading from the portal gets their own language;
- staff and the public document link get the customer's language: Spanish when more of the account's active contacts chose Spanish than English (`CustomerAccount::languageOf`). Staff can force one with `?locale=en` or `?locale=es` on the API.

Line items, titles and notes print as typed.

## Import from the old CRM

`crm:import-legacy` reads `tblstaff.default_language` and `tblclients.default_language` (contacts take their customer's language; the old CRM had no per-contact language). Blank means the old CRM's system language (`tbloptions.active_language`, English). Values starting with `spanish` become `es`; everything else becomes `en`. Re-running the import does not overwrite the language of someone who has already signed in to the rebuild. In the December 2026 copy: 10 customers Spanish, 41 English, 36 blank; 3 staff Spanish.

## Not built yet

Spanish staff screens, Spanish contract and proposal PDFs, Spanish automatic texts, Spanish booking emails (visitors have no language choice), and a language on leads (12 Spanish leads in the old CRM).
