# Languages (English and Spanish)

The old CRM let each customer and staff member pick English or Spanish. The rebuild keeps that choice per person and, so far, shows the **customer portal** in Spanish for people who pick it. Staff screens, customer emails and PDFs are still English only.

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

## Import from the old CRM

`crm:import-legacy` reads `tblstaff.default_language` and `tblclients.default_language` (contacts take their customer's language; the old CRM had no per-contact language). Blank means the old CRM's system language (`tbloptions.active_language`, English). Values starting with `spanish` become `es`; everything else becomes `en`. Re-running the import does not overwrite the language of someone who has already signed in to the rebuild. In the December 2026 copy: 10 customers Spanish, 41 English, 36 blank; 3 staff Spanish.

## Not built yet

Spanish staff screens, Spanish customer emails and PDFs (the old CRM printed PDFs in the customer's language), and a language on leads (12 Spanish leads in the old CRM).
