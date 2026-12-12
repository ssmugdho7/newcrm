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
