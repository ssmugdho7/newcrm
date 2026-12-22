# Lead forms (web-to-lead)

Administrators build public forms under **Leads > Web forms** (`/admin/lead-forms`). Anyone with a form's link can submit it without signing in. Each submission becomes a lead.

## Building a form

A form has a name, the status and source its leads get, the people who get them (none, one or several), the button text and the thank-you message. Name is always asked and required. Each other lead field (email, phone, company, job title, website, address, city, state, ZIP, country and message) can be off, optional or required. Only administrators can see, create, change or delete forms. Deleting needs `DELETE` typed. The form's link stops working at once, and its leads stay.

Options:

- **Notify**: tell the people assigned about each submission, or, with nobody assigned, every administrator and staff member with "See every lead". The notice appears in the bell and follows each person's email setting.
- **Allow duplicates**: on by default. When it is off and the email already belongs to a lead, the submission is added to that lead as a note instead of creating another lead.
- **Accept submissions**: off pauses the form. Its link shows "not found".

## Sharing

Each form has a link of the shape `/forms/wtl/{key}`, the same as the legacy CRM, and an iframe embed code (`?embed=1` drops the header). Only `/forms/*` pages may be framed by other sites. Every other page still refuses framing.

## Safety

- The public API is `GET` and `POST /api/v1/public/lead-forms/{key}`. It returns only the form's name, button text and fields, never its status, source or assigned people.
- Submissions are limited to 5 a minute per visitor and 120 an hour per form. Laravel validates every field against the form's own rules, and fields the form doesn't ask for are ignored.
- A hidden honeypot field catches simple bots. When it is filled, the API answers as if the submission worked and saves nothing.
- A lead from a form records the form (`leads.lead_form_id`), and its creator is the admin who built the form.

## Facebook lead ads

This replaces the legacy `facebookleadsintegration` add-on, which was never configured on production. A lead form can be a **Facebook lead ads** route instead of a website form. You choose that when creating it, and it can't be changed afterwards. A route has a name, a status, a source (add a Facebook source under lead settings if you want one; imported legacy Facebook sources come across), the people assigned, the notify and duplicate switches, and an optional **Facebook form ID**. A route with a form ID takes that form's leads, and a route without one takes every other form's. With no active route, Facebook leads are logged and dropped.

How a lead arrives:

1. Facebook calls `GET /api/v1/public/webhooks/facebook-leads` once to verify the endpoint (`hub.mode=subscribe`, `hub.verify_token` must match). After that it POSTs a `leadgen` change for each new lead.
2. Every POST must carry `X-Hub-Signature-256`, an HMAC of the raw body with the app secret. A missing or wrong signature gets 403 and nothing is fetched. The legacy module never checked this.
3. A queued job fetches the lead from the Graph API (`/{leadgen_id}` with the page access token). It maps:
   - `full_name` (or first and last name) to the name;
   - `email`, `phone_number`, `company_name`, `job_title` and the address parts to their lead fields.
   
   Any other answers, plus the ad, campaign and form, go into the description.
4. Each lead stores `external_id = facebook:{leadgen_id}` with a unique index, so a resent webhook never adds the lead twice. With duplicates off, a known email gets a note on the existing lead instead.

Throttles: verification 30 a minute, deliveries 240 a minute. A 4xx from Facebook (bad token, deleted lead) is logged and not retried. Other failures retry up to 5 times.

Setup:

1. In the server `.env`, set `FACEBOOK_APP_SECRET`, `FACEBOOK_VERIFY_TOKEN` (any long random string you choose) and `FACEBOOK_PAGE_ACCESS_TOKEN` (a long-lived page token with `leads_retrieval` and `pages_manage_metadata`). Optionally set `FACEBOOK_GRAPH_VERSION` (default `v25.0`). Intake stays off, and both URLs answer 404, until all three are set.
2. In the Facebook app, add the Webhooks product for **Page**. Use the callback URL shown on the route's page and the same verify token, then subscribe to `leadgen`.
3. Subscribe the page to the app (`POST /{page-id}/subscribed_apps?subscribed_fields=leadgen`), then send a test lead with the Lead Ads Testing Tool.

Run `php artisan test --filter=FacebookLeadsTest` for the signature, verification, routing, mapping and de-duplication checks.

## Import

`crm:import-legacy` brings over `tblweb_to_lead` with its key, so old embeds and links keep working once they point at the new site. Leads remember which form they came from. Legacy custom fields in forms are not carried over.

Run `php artisan test --filter=LeadFormTest` in `backend/` for the access, validation, duplicate, honeypot and notification checks.
