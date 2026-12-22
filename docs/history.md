# History of leads and sales documents

Each lead, estimate, invoice and credit note has a **History** panel listing what happened to it, newest first, 20 entries a page. Projects have their own [activity timeline](project-delivery.md). Nobody can edit or delete history entries.

## Who sees it

Staff only, following the record's own page:

- A lead's history: anyone who can open the lead (its creator, its assignees, public leads, or **See every lead**).
- An estimate's, invoice's or credit note's history: **View sales**.

Customers can't see history, and the API refuses it (403).

## What is recorded

Each entry has a sentence, who did it and when. "Who" is the staff member. When nobody was signed in it is **Automatic** (a web form, the Facebook connection, the mail reader, a scheduled job) or **Customer** (a payment made online).

| Record | Entries |
| --- | --- |
| Lead | Created the lead (or "Lead came in from {source}" when it arrived by itself); every status change, wherever it was made (board, list, lead page, conversion); who it was assigned to, when that changes on the lead's page; conversion to a customer. |
| Estimate, invoice, credit note | Created as a draft; published; voided; emailed to the customer (with how many contacts); overdue reminder sent; made into an invoice, and created from an estimate; payment recorded or removed; credit applied (on both the credit note and the invoice); paid online by card; repeating invoice made its next draft, or was stopped; draft moved to Trash. |

Edits to a draft's lines are not recorded, as in the old CRM. Lead notes stay in the Notes panel and calls in the Call log.

## Opened by the customer

A published estimate, invoice, credit note, contract or proposal shows staff how often and when the customer opened it, latest first, or that it hasn't been opened yet. This replaces the old CRM's views tracking.

- It counts when the document is on a customer's screen, from the emailed link or in the portal, at most once an hour per document. The page itself reports it, so mail scanners and link previews that only fetch the address don't count. Someone signed in as staff who opens the customer link doesn't count.
- In the portal the contact's name is kept. From a link it isn't known who opened it, and no address or device is stored.
- The staff member who wrote the document gets a notice under the bell each time one is recorded, if they may still view sales. It isn't emailed.
- Reading needs **View sales**. Portal reports are limited to the contact's own account and portal rights, link reports to the exact link of a published document. Everything else answers 404 or 403.

API: `GET /api/v1/record-views?record_type=&record_id=`, `POST /api/v1/portal/record-views/{kind}/{id}`, `POST /api/v1/public/record-views/{kind}/{id}/{hash}`.

## Import

The legacy importer brings over `tbllead_activity_log` (lead history) and `tblsales_activity` (estimate and invoice history). Run it alone with `--only=history`. The old CRM stored each entry as a code and saved values. The import writes them as plain English sentences, for example "Status changed from Unpaid to Overdue" or "Recorded a payment of $2,350.00 (payment #48)". It keeps the original date and the staff member (or "Automatic" for the old scheduled jobs, "Customer" for customer actions, or the name the old CRM saved for staff who weren't imported). Free-text entries staff typed in the old CRM come across as written. Entries on records that weren't imported (deleted estimates, purchase orders) are skipped and listed. A repeat run updates entries instead of adding them twice.

The local copy of the old CRM from 5 December 2026 had 152 lead entries, all placed, and 182 sales entries, of which 156 were placed. The other 26 belong to estimates, invoices or a purchase order that weren't imported.

## API

`GET /api/v1/record-activity?record_type={lead|estimate|invoice|credit_note}&record_id=&page=` returns `data` (`summary`, `actor`, `created_at`, `action`) and `meta` (`current_page`, `last_page`, `total`).
