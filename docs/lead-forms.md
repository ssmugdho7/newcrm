# Lead forms (web-to-lead)

Administrators build public forms under **Leads > Web forms** (`/admin/lead-forms`). Anyone with a form's link can submit it without signing in. Each submission becomes a lead.

## Building a form

A form has a name, the status and source its leads get, an optional assignee, the button text and the thank-you message. Name is always asked and required. Each other lead field (email, phone, company, job title, website, address, city, state, ZIP, country and message) can be off, optional or required. Only administrators can see, create, change or delete forms. Deleting needs `DELETE` typed. The form's link stops working at once, and its leads stay.

Options:

- **Notify**: tell the assignee about each submission, or, with no assignee, every administrator and staff member with "See every lead". The notice appears in the bell and follows each person's email setting.
- **Allow duplicates**: on by default. When it is off and the email already belongs to a lead, the submission is added to that lead as a note instead of creating another lead.
- **Accept submissions**: off pauses the form. Its link shows "not found".

## Sharing

Each form has a link of the shape `/forms/wtl/{key}`, the same as the legacy CRM, and an iframe embed code (`?embed=1` drops the header). Only `/forms/*` pages may be framed by other sites. Every other page still refuses framing.

## Safety

- The public API is `GET` and `POST /api/v1/public/lead-forms/{key}`. It returns only the form's name, button text and fields, never its status, source or assignee.
- Submissions are limited to 5 a minute per visitor and 120 an hour per form. Laravel validates every field against the form's own rules, and fields the form doesn't ask for are ignored.
- A hidden honeypot field catches simple bots. When it is filled, the API answers as if the submission worked and saves nothing.
- A lead from a form records the form (`leads.lead_form_id`), and its creator is the admin who built the form.

## Import

`crm:import-legacy` brings over `tblweb_to_lead` with its key, so old embeds and links keep working once they point at the new site. Leads remember which form they came from. Legacy custom fields in forms are not carried over.

Run `php artisan test --filter=LeadFormTest` in `backend/` for the access, validation, duplicate, honeypot and notification checks.
