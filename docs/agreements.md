# Contracts and proposals

Contracts and proposals are text that a customer reads and then accepts with a typed name and a drawn signature. They replace the legacy CRM's Contracts and Proposals modules. Admin: **Contracts** (`/admin/agreements`). Portal: **Agreements** (`/portal/agreements`). Public links: `/contract/{id}/{hash}` and `/proposal/{id}/{hash}`. These are the same shape as legacy emails, so old links keep working after the import.

## Access and visibility

| Who | What |
| --- | --- |
| Staff with `sales.manage` (and administrators) | List, write, edit drafts, send, email again, void, move to Trash. |
| Customer contacts | Only their own account's agreements that are not drafts. Contracts need the **Contracts** right, and proposals need the **Proposals** right, on the contact. With neither right, the API answers 403 and the portal tab is hidden. |
| Anyone with the link | One sent, accepted, declined or void agreement, by id and its 32-character hash. Drafts and wrong hashes give 404. Staff-only fields (revision, signer IP, creator) are never sent. |

## Rules

- A **contract** needs a customer. A **proposal** goes to a customer or a lead. Contracts have a start and end date, and proposals have an "open until" date.
- Text is **plain text** (paragraphs) or **formatted** (`content_format` `text` or `html`). Plain text is shown as text, never as HTML.
- **Formatted** text keeps the layout of a pasted contract: headings, bold and underline, lists, tables with widths and borders, alignment, colours, and images. The editor has a Formatted switch, a toolbar, **Insert image** (JPEG, PNG, GIF or WebP up to 5 MB, stored once and served at `/content-images/{hash}`), and **Edit HTML** for pasting a contract's source. On every save the API cleans the HTML with an allow-list (`SafeHtml::document`): scripts, event handlers, embeds, forms and unsafe styles (`url()`, positioning, anything outside a fixed list of properties) are removed, and images must be https, a CRM image or a small inline image. Formatted text can be up to 250,000 characters of HTML; plain text up to 60,000.
- The staff page, the portal and the customer's signing page show formatted text the same way. Wide tables scroll inside the text, not the page, so it reads on a phone. **Download PDF** gives a copy (see below); **Print** still works.
- Merge field values are HTML-escaped when they go into formatted text.
- Only drafts can be edited. Each edit sends the `revision` it started from, and a stale one answers 409.
- **Send** (draft → sent) can email everyone who may see it: account contacts with the right, portal access and email turned on, or the lead's email address. **Email again** resends it and answers 409 when nobody can receive it.
- **Accept** needs a typed name, a drawn signature and the "I agree" box. The signature must be a real PNG of at most 2000×1000. **Decline** needs nothing. The API saves the name, email, IP, time and signature. Either answer works only once, only while it is sent, and for proposals only until "open until" has passed. The author gets a bell alert and an email.
- **Clear signature** (administrators only, typed `DELETE`) puts an accepted agreement back to draft. It removes the signer's name, email, IP, time and signature so the text can be changed and sent for signature again, as the legacy CRM allowed. A staff comment keeps who signed, when and from which IP, and who cleared it. Route: `POST /api/v1/agreements/{id}/clear-signature` with `revision` and `confirmation`.
- The signing record (time with time zone, signer, email and IP for staff, and the signature) shows first on the page, above the text, so it is seen at once on a phone and prints with the agreement.
- **Void** withdraws a sent or accepted agreement. An accepted agreement can't be deleted, because it is the signed record. Everything else moves to Trash with typed confirmation, and an administrator can restore it.
- Answer endpoints are limited to 10 a minute, and public reads to 60 a minute.

## PDF downloads

Every contract and proposal has **Download PDF**: staff with **See sales** get any of them, drafts too (stamped DRAFT); contacts with the contracts or proposals right get their account's sent, signed, declined or withdrawn ones in the portal; and the emailed link offers it without signing in. It follows the [PDF layout](sales-documents.md#pdf-layout): the contract logo (or the PDF logo) with the company details, kind and number, who it is for (customer with billing address, or the lead), value, term or "open until", sent date and status, the title and the text, and the signing record. The signing record prints at the top or at the end, as the layout says. Staff copies show the signer's email and IP address; customer copies, like the screen, show the name, time and signature only.

Plain text prints as escaped paragraphs. Formatted text prints as stored (already cleaned by `SafeHtml::document`). Images the CRM keeps (`/content-images/…`) and inline images are embedded; images on other sites, such as old contract logos still on the old CRM, print as their description in brackets, because the PDF builder may not reach the network. Re-upload those images to print them.

Routes: `GET /api/v1/agreements/{id}/pdf` (`sales.view`), `GET /api/v1/portal/agreements/{id}/pdf` (own account and right, not drafts), `GET /api/v1/public/agreements/{kind}/{id}/{hash}/pdf` (not drafts, 20 a minute). The frontend streams them through `/agreement-pdf/…` so the session token stays on the server. Run `php artisan test --filter=PdfLayoutTest` in `backend/`.

## Templates

**Contracts → Templates** (`/admin/agreements/templates`) keeps reusable contract and proposal text, like the legacy contract templates.

| Who | What |
| --- | --- |
| Staff with `sales.view` | List, search (name and text), open and preview templates, and insert them while writing. |
| Staff with `sales.manage` | Add, edit and delete templates (typed `DELETE`), and **Save as template** from the contract editor. |

- In the editor, **Templates** opens a search. Choosing one previews the full text; **Insert at cursor** or **Replace the text** puts it in the terms box, where it can still be edited. A contract keeps its own copy: changing or deleting a template never changes a contract written from it.
- Templates can be plain or formatted, like contracts. Inserting a formatted template switches the contract to formatted text.
- Routes: `GET` and `POST /api/v1/agreement-templates` (`?kind=`, `?q=`; returns `can_manage`), `GET`, `PATCH` and `DELETE /api/v1/agreement-templates/{id}`.
- Import: `crm:import-legacy --only=templates` brings `tbltemplates` rows of type `contracts` and `proposals` across as formatted text, renaming legacy custom field placeholders (such as `{contracts_down}`) to the new names. A template someone has saved here is never overwritten; an untouched one is refreshed on the next run. In the dry run against the 2026-12-05 export, 32 contract templates came across; the one e-invoice template was skipped.

## Merge fields

**Insert field** in the editor lists the fields that can go in the text, with a search box: the customer's company, contact first, last and full name, email, phone, street, city, state, ZIP, full and service address; the agreement's number, title, value and dates; our company name; today's date; and the signer's initials. Custom fields on contracts, proposals and customers are listed too, as `{contract_<name>}` and `{customer_<name>}` (for example an EIN field on customers is `{customer_ein}`); administrators add more under **Custom fields**. Sensitive and hidden custom fields are never offered or filled in.

- Fields are filled in when the agreement is **sent**, so the customer reads and signs the final text. The names follow the legacy CRM (`{client_company}`, `{contact_firstname}`, `{contract_datestart}`…), so imported templates work.
- `{customer_initials}`, `{contacts_initials}` and `{initials}` are filled in with the initials of the name the customer types when they **accept**.
- An unknown field is left as typed. The code is `App\Support\AgreementMerge`; the list comes from `GET /api/v1/agreement-templates/fields?kind=`.

## Comments

Staff and the customer can talk about a contract or proposal on its page, like the legacy contract and proposal comments.

| Who | What |
| --- | --- |
| Staff with `sales.view` | Read the comments on any agreement. |
| Staff with `sales.manage` | Write comments, including notes on drafts. Delete their own comments with typed confirmation. Administrators can delete any comment. |
| Customer contacts | Read and write comments on agreements they can open in the portal (not drafts, and only with the Contracts or Proposals right). |
| Anyone with the link | Read and write comments on that one agreement, with an optional name. Without a name, a lead's comment shows the lead's name, and anyone else shows as "Customer". |

- A staff comment on a sent, accepted, declined or void agreement emails the people who may see it (contacts with the right and email on, or the lead), with a link back to the page. Comments on drafts send nothing.
- A customer comment sends a bell alert to the staff member who wrote the agreement.
- Comments are plain text, at most 5,000 characters. Staff may post 30 a minute; customers 10 a minute from the portal or the link.

## Legacy import

Contract and proposal text keeps its legacy layout as formatted text (cleaned with `SafeHtml::document`); images from the old uploads folder are copied across, and images on other sites (such as the old CRM's `/media/` logos) keep their address, so they need the old site, or a re-upload, after switch-over. In the dry run against the 2026-12-05 export, 21 of 24 contracts and all 24 proposals came across formatted; 3 contracts had no text and use their description.

The `agreements` step of `crm:import-legacy` brings over contracts and proposals:
- **Contracts:**
  - `signed` or `marked_as_signed` → accepted.
  - `not_visible_to_client` → draft.
  - Otherwise → sent.
  - Rows in the legacy trash are skipped.
- **Proposals:**
  - Status 6 → draft, 2 → declined, 3 → accepted, others → sent.
  - `{proposal_items}` is replaced with the proposal's line items.
- **Both:** the legacy `hash` is kept, so emailed links still open. Signature images are copied from `uploads/contracts/{id}/` and `uploads/proposals/{id}/` when the uploads copy has them.
- **Comments:** `tblcontract_comments` and `tblproposal_comments` come across with their date. A staff id of 0 was the customer. A comment by staff who were not imported shows as "Former staff". Comments on contracts or proposals that were skipped are skipped too.
