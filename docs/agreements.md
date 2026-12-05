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
- Text is plain text with paragraphs. It is shown as text, never as HTML. Imported legacy HTML is converted to text.
- Only drafts can be edited. Each edit sends the `revision` it started from, and a stale one answers 409.
- **Send** (draft → sent) can email everyone who may see it: account contacts with the right, portal access and email turned on, or the lead's email address. **Email again** resends it and answers 409 when nobody can receive it.
- **Accept** needs a typed name, a drawn signature and the "I agree" box. The signature must be a real PNG of at most 2000×1000. **Decline** needs nothing. The API saves the name, email, IP, time and signature. Either answer works only once, only while it is sent, and for proposals only until "open until" has passed. The author gets a bell alert and an email.
- **Void** withdraws a sent or accepted agreement. An accepted agreement can't be deleted, because it is the signed record. Everything else moves to Trash with typed confirmation, and an administrator can restore it.
- Answer endpoints are limited to 10 a minute, and public reads to 60 a minute.

## Legacy import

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
