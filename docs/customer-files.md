# Customer files

Administrators can open **Files**, choose a customer account and upload a file up to 10 MB: PDF, photos (JPEG, PNG, WebP and iPhone HEIC/HEIF), Word, Excel, CSV or text. A staff upload stays internal until shared with that account. The administrator can change sharing later. Customers can download shared files and upload documents visible to themselves and administrators. Other contacts on the same account only see uploads an administrator has shared.

Downloads require a fresh authorization check against the account or uploader. Next.js uses the existing session server-side and streams an attachment from Laravel. Files are stored outside the public web root under the private Laravel local disk, keyed by generated IDs. The browser never receives disk paths or access tokens.

`DELETE` moves the file into Trash and retains its stored contents. A customer may restore their own upload if they moved it to Trash. Administrator removals are recoverable from the administrator Trash. Moving a shared file to Trash or turning off sharing blocks new downloads immediately. Keep the backend private storage volume persistent and include it in backups with the matching database.

This workflow uses local private storage. Dropbox and Google Drive chooser references, file previews, per-contact sharing grants, are separate parity work. Legacy files import with `crm:import-legacy`. Before migration, reconcile each record's account, contact ownership, original file bytes and visibility.

Run `php artisan test --filter=CustomerFilesTest` from `backend/` to verify authorization boundaries, sharing and Trash.

## Project files

The project page lists every file of the project's customer account, with files attached to that project first. Project members (and staff with **Manage projects**) can see, download and attach files there without the account-wide **Manage customer files** grant. An attachment is staff only unless "Share with the customer" is ticked, which is offered only on projects visible in the portal. Shared attachments appear in the customer's Files. Attaching is recorded in the project activity.

Routes: `GET|POST /api/v1/projects/{project}/files`, `GET /api/v1/projects/{project}/files/{file}`.

## Attachments on sales records

Files attached to a contract, proposal, estimate, invoice, credit note or expense in the legacy CRM import linked to that record and are listed on its page under **Attachments** (or **Receipts and files** for an expense). Staff with **Manage sales** can see and download them. A file staff shared with the customer also appears in the customer's Files, under the usual rules. Uploading new attachments to these records isn't built yet; attach them to the customer in **Files**.

Routes: `GET /api/v1/records/{type}/{id}/files`, `GET /api/v1/records/{type}/{id}/files/{file}`, where `type` is `agreement`, `sales-document` or `expense`.

## Server limits

10 MB uploads need PHP's `upload_max_filesize` and `post_max_size` at 12M or more on the API server (Bluehost: MultiPHP INI Editor). The Next.js server accepts Server Action bodies up to 11 MB.
