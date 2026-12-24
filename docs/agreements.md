# Contracts and proposals

Contracts and proposals are text that a customer reads and then accepts with a typed name and a drawn signature. They replace the legacy CRM's Contracts and Proposals modules. Admin: **Contracts** (`/admin/contracts`) and **Proposals** (`/admin/proposals`); the earlier `/admin/agreements` addresses, used in emails and alerts, redirect to the right one. Portal: **Agreements** (`/portal/agreements`). Public links: `/contract/{id}/{hash}` and `/proposal/{id}/{hash}`. These are the same shape as legacy emails, so old links keep working after the import.

## Access and visibility

| Who | What |
| --- | --- |
| Staff with `sales.view` | List, filter, export, open, download PDFs, read comments, tasks and renewals. |
| Staff with `sales.manage` (and administrators) | Write, edit until signed, send, mark as sent or signed, copy, renew, void, move to Trash, and manage contract types. |
| Customer contacts | Only their own account's agreements that are not drafts and not marked **Hide from customer**. Contracts need the **Contracts** right, and proposals need the **Proposals** right, on the contact. With neither right, the API answers 403 and the portal tab is hidden. |
| Anyone with the link | One sent, accepted, declined or void agreement, by id and its 32-character hash. Drafts and wrong hashes give 404. The attachments that belong to the text (exhibits, see below) download from the same link. Staff-only fields (revision, signer IP, creator, private description, the text before its fields are filled in) are never sent. |

A contract can be **restricted**: then only its assigned staff, whoever wrote it and administrators find it. For everyone else it doesn't exist (404), also in lists, counters, exports, customer files, notes, comments, tags and invoices. The rule is one global scope on the `Agreement` model (`Agreement::ACCESS`), so a new query is covered by default. Customers aren't affected.

## Rules

- A **contract** needs a customer. A **proposal** goes to a customer or a lead. Contracts have a start and end date, and proposals have an "open until" date.
- Text is **plain text** (paragraphs) or **formatted** (`content_format` `text` or `html`). Plain text is shown as text, never as HTML.
- **Formatted** text keeps the layout of a pasted contract: headings, bold and underline, lists, tables with widths and borders, alignment, colours, and images. The editor has a Formatted switch, a toolbar, **Insert video** (a YouTube or Vimeo address; the PDF prints a link instead), **Insert image** (JPEG, PNG, GIF or WebP up to 5 MB, stored once and served at `/content-images/{hash}`), and **Edit HTML** for pasting a contract's source. On every save the API cleans the HTML with an allow-list (`SafeHtml::document`): scripts, event handlers, embeds other than YouTube and Vimeo videos, forms and unsafe styles (`url()`, positioning, anything outside a fixed list of properties) are removed, and images must be https, a CRM image or a small inline image. Formatted text can be up to 250,000 characters of HTML; plain text up to 60,000.
- The staff page, the portal and the customer's signing page show formatted text the same way. Wide tables scroll inside the text, not the page, so it reads on a phone. **Download PDF** gives a copy (see below); **Print** still works.
- Merge field values are HTML-escaped when they go into formatted text.
- A draft can be saved without text; it can't be sent without it. An agreement can be edited **until it is signed**, sent ones included, as in the legacy CRM: the customer's link shows the new text. Each edit sends the `revision` it started from, and a stale one answers 409. The customer's answer sends the `version` of the text they read, so nobody signs text that changed while they were reading: they get 409 and see the new text first.
- After signing, only the private details can change: type, project, description, hide from customer, and custom fields (`PATCH /api/v1/agreements/{id}/details`).
- **Send** (draft → sent) emails the chosen contacts, or everyone who may see it: account contacts with the right, portal access and email turned on, or the lead's email address. It can add a message, copies (CC) and the PDF. The dialog lists the fields in the text that are still empty. **Mark as sent** makes it ready to sign without an email. **Email again** resends it and answers 409 when nobody can receive it.
- **Accept** needs a typed name, a drawn signature and the "I agree" box. The signature must be a real PNG of at most 2000×1000. **Decline** needs nothing. The API saves the name, email, IP, time and signature. Either answer works only once, only while it is sent, and for proposals only until "open until" has passed. The author gets a bell alert and an email.
- **Clear signature** (administrators only, typed `DELETE`) puts an accepted agreement back to draft. It removes the signer's name, email, IP, time and signature so the text can be changed and sent for signature again, as the legacy CRM allowed. A staff comment keeps who signed, when and from which IP, and who cleared it. Route: `POST /api/v1/agreements/{id}/clear-signature` with `revision` and `confirmation`.
- The signing record (time with time zone, signer, email and IP for staff, and the signature) shows first on the page, above the text, so it is seen at once on a phone and prints with the agreement.
- **Mark as signed** records a contract signed on paper: no name or signature image is stored, and it can be taken back.
- **Void** withdraws a sent or accepted agreement. An accepted agreement can't be deleted, because it is the signed record. Everything else moves to Trash with typed confirmation, and an administrator can restore it.
- Answer endpoints are limited to 10 a minute, and public reads to 60 a minute.

## The contracts page

It follows the legacy page, with the same counters and charts, in the new look.

- **Counters**: Active, Expired, About to expire (ends within 7 days), Recently added (last 7 days) and Trash. Each opens its list. Trash and hidden contracts are left out of the others.
- **Charts**: contracts by type and value by type, every type listed. A bar opens that type.
- **Table**: number, subject, customer, type, value, start, end, project, signature, and the company's own contract fields as columns (never sensitive ones). Sorting (end date first by default), hidden columns and page length are remembered per browser. A red edge marks an unsigned contract past its end date.
- **Filters**: status, signature, type (several, or none), year, start and end dates, value, and saved filters (kept in the browser). **Export** gives a CSV of the filtered list (formulas are neutralised) or prints it. **Delete selected** asks for typed confirmation; signed contracts are kept.
- "Today" is the New York day (`App\Support\BusinessDay`).

Code: `App\Support\ContractList`, `ContractController`, `frontend/src/components/agreements/contracts-page.tsx`. Routes: `GET /api/v1/contracts/summary`, `GET /api/v1/contracts/export`, `GET /api/v1/contracts/options`.

## Working on a contract

`/admin/contracts/new` and `/admin/contracts/{id}` are the same form with tabs: contract information, content, attachments, comments, renewal history, tasks, notes, reminders, emails and views, and templates. Everything is saved with one **Save contract** (Ctrl+S).

- **Filling in**: the fields in the text show their value at once, marked, and follow the form before it is saved (`POST /api/v1/contracts/live-fields`, which stores nothing). A note lists empty and unknown fields and jumps to where each is typed. Pasting a full address into the property address fills the street, city, state and ZIP fields.
- **Renewals** keep the old and new dates and value. A renewal takes a signed contract back to waiting for a signature unless **Keep the signature** is ticked, and the last one can be undone.
- **Copy** makes a draft with the same text, custom fields, tags and files. **Convert to project** opens a new project filled in from the contract and links the two.
- **Assigned staff** (`agreement_assignees`) get a notice when added, and hear when the customer signs, declines or comments and before the contract ends. Only people who can see contracts can be chosen. Nobody can lock themselves out of a restricted contract. The list has an Assigned to column and filter.
- **Milestones** (`agreement_milestones`): a name, due date, amount and notes, ticked off when done (with who and when). The team gets one notice when a milestone is due. **Create invoice** opens a new invoice with the milestone as its first line. Deleting one keeps its invoices.
- **Invoices** lists the estimates, invoices and credit notes made for the contract (`sales_documents.agreement_id`), with its value, what was invoiced and paid, and what is left to invoice. An existing document of the same customer can be added or taken off; that never changes the document.
- **Exhibits**: an attachment can say what it is (exhibit, warranty, photos, insurance, permit, other document). When it is also shared with the customer it is part of the contract: it is listed under the text, on the signing page, in the portal and in the PDF, and it counts in the `version` the customer signs. After signing it can't be changed, unshared or deleted until the signature is cleared.
- **Preview as customer** (`/admin/contracts/{id}/preview`, proposals too) shows a draft exactly as the customer will get it, with the signing form switched off, and the PDF. It sends and records nothing.
- **Expiry alerts**: `crm:contract-expiry` tells the writer and the customer's account managers once, before a contract ends.
- Customer, project and lead pages list their agreements, with a button to start one already filled in.

Routes: `GET|POST /api/v1/agreements/{id}/milestones`, `PATCH|DELETE …/milestones/{milestone}`, `GET /api/v1/agreements/{id}/documents`, `PUT|DELETE …/documents/{document}`, `GET /api/v1/agreements/{id}/preview`, `PATCH /api/v1/records/agreement/{id}/files/{file}` (`label`, `customer_visible`), `GET /api/v1/public/agreements/{kind}/{id}/{hash}/files/{file}` and `GET /api/v1/portal/agreements/{id}/files/{file}` (exhibits only). Reading needs `sales.view`, changing `sales.manage`. Tests: `ContractTeamTest`.

## Proposals

`/admin/proposals` follows the legacy page: counters with amounts per status, the table, and the pipeline board (`?view=board`).

- **Line items** (optional): the same editor, price list, taxes, discount, adjustment and optional lines as estimates (`App\Support\LineItems`). The API adds up the totals; a total sent by the browser is ignored when there are lines. Without lines, the total is typed.
- **In the text**, `{proposal_items}` becomes the table of items and totals. When the text doesn't use it, the table goes below the text. The signed `version` covers the lines, so nobody accepts prices that changed while they were reading.
- **Written to**: name, email, phone and address. Empty boxes use the customer's or lead's own details. For a lead, the proposal is emailed to the address typed here; for a customer, only when nobody on the account can receive it.
- **Assigned to** gets the alerts besides the writer. **The customer can comment** can be turned off; the API then answers 409.
- **Statuses**: draft, sent, open, revised, declined, accepted. Open and revised are stages of a sent proposal (`agreements.stage`), so the customer can still accept it. Expired is a sent proposal past "open until". Staff move proposals on the board or from **More** without an email (`POST /api/v1/proposals/{id}/state`). One the customer signed can't be moved; an administrator clears its signature first.
- **Convert** (`POST /api/v1/proposals/{id}/convert`, `to` = `estimate` or `invoice`) makes a draft with the same lines and totals, links the two (`sales_documents.proposal_id`) and marks the proposal accepted. It works once per proposal, never for a declined or withdrawn one, and a lead must be a customer first.
- **Access**: `sales.view` reads the list, board, counters and export; `sales.manage` changes, moves and converts.

Routes: `GET /api/v1/proposals`, `/summary`, `/board` and `/export`. Code: `App\Support\ProposalList`, `ProposalController`, `frontend/src/components/proposals/`.

## Contract types

`/admin/contracts/types` (or **+** beside the type in the form). Reading needs `sales.view`, changing needs `sales.manage`. Names are unique. Deleting a type (typed `DELETE`) keeps its contracts, without a type. Routes: `GET`, `POST /api/v1/contract-types`, `PATCH`, `DELETE /api/v1/contract-types/{id}`.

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

- The text is stored with its fields, and a filled-in copy is made when the agreement is **sent** and each time a sent one is saved. The customer reads and signs that copy. The names ignore upper and lower case and follow the legacy CRM (`{client_company}`, `{contact_firstname}`, `{contract_datestart}`…), so imported templates work.
- `{customer_initials}`, `{contacts_initials}` and `{initials}` are filled in when the customer **accepts**. The page asks them to draw their initials once; the drawing goes in each place, and the initials of the typed name are used when there is no drawing.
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

The import did not bring the contract type, project, private description, "marked as signed" or the contract fields nobody had filled in. `crm:complete-legacy-contracts` adds them from the same restored copy (`--dry-run` first). It only fills in what is empty here and leaves everything staff changed alone, so unlike the import it is safe on the live CRM and can be repeated.

`crm:complete-legacy-proposals` does the same for proposals: line items with their taxes, discount and adjustment, date, assigned person, who it was written to, the open or revised stage, and comments that were turned off. It also corrects the value of proposals with a down payment: the legacy CRM kept the down payment in `total` and the price in `sc_contract_total`, and the import read `total`. Other totals are not changed. It lists the values it corrects, and the proposals whose lines don't add up to their total.
