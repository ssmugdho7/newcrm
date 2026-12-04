# Customer files

Administrators can open **Files**, choose a customer account and upload a PDF, image or text file up to 2 MiB. A staff upload stays internal until shared with that account. The administrator can change sharing later. Customers can download shared files and upload documents visible to themselves and administrators. Other contacts on the same account only see uploads an administrator has shared.

Downloads require a fresh authorization check against the account or uploader. Next.js uses the existing session server-side and streams an attachment from Laravel. Files are stored outside the public web root under the private Laravel local disk, keyed by generated IDs. The browser never receives disk paths or access tokens.

`DELETE` moves the file into Trash and retains its stored contents. A customer may restore their own upload if they moved it to Trash. Administrator removals are recoverable from the administrator Trash. Moving a shared file to Trash or turning off sharing blocks new downloads immediately. Keep the backend private storage volume persistent and include it in backups with the matching database.

This workflow uses local private storage. Dropbox and Google Drive chooser references, file previews, per-contact sharing grants, and legacy record import are separate parity work. Before migration, reconcile each record's account, contact ownership, original file bytes and visibility.

Run `php artisan test --filter=CustomerFilesTest` from `backend/` to verify authorization boundaries, sharing and Trash.
