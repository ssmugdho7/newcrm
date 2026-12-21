# Customer files

Administrators can open **Files**, choose a customer account and upload a file up to 10 MB of an allowed type (see below; by default PDF, photos (JPEG, PNG, WebP and iPhone HEIC/HEIF), Word, Excel, CSV or text). A staff upload stays internal until shared with that account. The administrator can change sharing later. Customers can download shared files and upload documents visible to themselves and administrators. Other contacts on the same account only see uploads an administrator has shared.

**Sharing** on a file has three choices: nobody at the customer, everyone at the customer, or only the contacts ticked. A contact who moves to another customer account loses the file at once. Staff with **Manage customer files** see the names of the account's active contacts there.

**Add a Dropbox or Google Drive link** keeps a link among a customer's files (staff with **Manage customer files** only; https links on dropbox.com, drive.google.com or docs.google.com). The file itself stays in Dropbox or Drive, which decides who can open it, so turning off sharing here hides the link but doesn't close the file there. Customers can't add links; they upload the file instead.

Downloads require a fresh authorization check against the account or uploader. Next.js uses the existing session server-side and streams an attachment from Laravel. Files are stored outside the public web root under the private Laravel local disk, keyed by generated IDs. The browser never receives disk paths or access tokens.

`DELETE` moves the file into Trash and retains its stored contents. A customer may restore their own upload if they moved it to Trash. Administrator removals are recoverable from the administrator Trash. Moving a shared file to Trash or turning off sharing blocks new downloads immediately. Keep the backend private storage volume persistent and include it in backups with the matching database.

This workflow uses local private storage. File previews are not built. Legacy files import with `crm:import-legacy`. The old CRM showed a customer's own file only to the contacts ticked on it (`tblshared_customer_files`), so those files arrive shared with the same contacts, not the whole account. Dropbox and Drive links come across as links. Before migration, reconcile each record's account, contact ownership, original file bytes and visibility.

Routes added for this: `POST /api/v1/files/links` (`customer_account_id`, `name`, `link_url`, `customer_visible`) and `contact_ids` on `PATCH /api/v1/files/{id}/sharing`.

Run `php artisan test --filter=CustomerFilesTest` from `backend/` to verify authorization boundaries, sharing and Trash.

## Project files

The project page lists every file of the project's customer account, with files attached to that project first. Project members (and staff with **Manage projects**) can see, download and attach files there without the account-wide **Manage customer files** grant. An attachment is staff only unless "Share with the customer" is ticked, which is offered only on projects visible in the portal. Shared attachments appear in the customer's Files. Attaching is recorded in the project activity.

Routes: `GET|POST /api/v1/projects/{project}/files`, `GET /api/v1/projects/{project}/files/{file}`.

## Attachments on sales records

A contract, proposal, estimate, invoice, credit note or expense lists its files on its page under **Attachments** (or **Receipts and files** for an expense). Files attached in the legacy CRM come across with the import.

- **Who**: staff with **Manage sales** can see, download, add and remove them. Customers and other staff get 403.
- **Adding**: the same types and 10 MB limit as customer files, up to 12 uploads a minute. The file belongs to the record's customer. **Share with the customer** puts it in the customer's Files, under the usual rules; it's offered only when the record has a customer (not for an overhead expense or a proposal to a lead), and the API refuses it otherwise.
- **Removing** asks for DELETE typed and moves the file to Trash (Customer files), where an administrator can restore it. A shared file disappears from the customer's Files at once.

Routes: `GET` and `POST /api/v1/records/{type}/{id}/files`, `GET` and `DELETE /api/v1/records/{type}/{id}/files/{file}` (body `confirmation: DELETE`), where `type` is `agreement`, `sales-document` or `expense`. Run `php artisan test --filter=RecordFilesTest` in `backend/`.

## Server limits

10 MB uploads need PHP's `upload_max_filesize` and `post_max_size` at 12M or more on the API server (Bluehost: MultiPHP INI Editor). The Next.js server accepts Server Action bodies up to 11 MB.

## Allowed file types

**Settings → File uploads** sets which types people may upload to customer files, project files, files on contracts, invoices and expenses, support ticket attachments and team chat (chat also always takes GIFs). Laravel enforces the list on every upload, checking the file's content, not only its name; file pickers and hints follow it.

- Administrators pick from a fixed list: documents (PDF, Word, RTF, OpenDocument, text), spreadsheets (Excel, CSV, OpenDocument), presentations (PowerPoint), images (JPEG, PNG, WebP, GIF, HEIC/HEIF, TIFF, BMP, Photoshop), video (MP4, MOV, WebM), audio (MP3, M4A, WAV) and archives (ZIP, RAR). At least one type must stay on.
- Types a browser could run are never offered, even though the legacy CRM allowed some: web pages (`.htm`, `.html`), SVG, XML, PHP and other scripts or programs. The legacy list's CAD and layout types (`.dwg`, `.dfx`, `.skp`, `.crd`, `.layout`) aren't offered either, because their content can't be checked; zip them first.
- Until an administrator saves a list, the default above applies. The setting is stored in `crm_settings` (`upload_types`), with who changed it last.
- Everyone signed in (staff and customers) can read the list (`GET /api/v1/settings/upload-types`); only administrators change it (`PUT`). Vendor documents, contract images and sign-in images keep their own fixed types.
- The 10 MB limit per file is unchanged.
