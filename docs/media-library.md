# Media library

The staff **Media** page (`/admin/media`, legacy Media module) holds files the team uses again and again but that don't belong to one customer or record: logos, product sheets, brochures, photos for emails and contracts. Customer and record files stay where they are ([customer files](customer-files.md)).

## Access and visibility

- Every staff member has the page. Customers have no access (403).
- **Top-level folders** say who can see everything inside them:
  - **Only me** (`private`): the folder's owner and administrators.
  - **All staff** (`team`): everyone on the staff side can open it and add files and folders.
  - **Public links** (`public`): all staff, and each file gets a link that works without signing in: `/media/{key}/{name}`. The 40-character random key is the only secret; the name is for people.
- Subfolders follow their top-level folder. Folders go up to 5 levels deep.
- Files outside any folder are **My files**: only the uploader sees them, administrators included only through Trash.
- The folder's owner, the top-level folder's owner and administrators rename folders, change who can see them and delete them.
- The uploader, the top-level folder's owner and administrators rename, move and delete files. Others in a shared folder can open, download and copy links.

## Working with files

- **Upload files** (or drop files on the page) sends each file on its own, up to 10 MB each, of the types an administrator allows in **Admin → File uploads**.
- Right-click a file or folder, or use its **⋯** button, for the actions. The menu works with the keyboard (arrow keys, Home, End, Escape).
  - Files: Open (images and PDFs open in a new tab, anything else downloads), Download, Copy link (the public link in a public folder, otherwise the staff link), Rename, Move to, Delete.
  - Folders: Open, Copy link, Rename, Who can see it (top-level only), Delete.
- **Rename** keeps the file's type: "roof" stays "roof.jpg".
- **Move to** lists every folder the person can open, plus My files. A file moved to My files becomes the mover's own.
- **Delete** asks for typed `DELETE`. Files go to Trash, where an administrator can restore them. A file restored after its folder was deleted comes back in its uploader's My files.
- A folder must be empty to be deleted (409 otherwise).
- **Search** finds files by name across every folder the person can open.
- Turning a public folder to All staff or Only me, moving a file out of it, or deleting the file stops its link at once. The public response may be cached for up to 5 minutes.

## Safety

- Public links and staff previews only show JPEG, PNG, GIF, WebP and PDF in the page, with `nosniff` and, for images, a sandboxed `Content-Security-Policy`. Everything else downloads as `application/octet-stream`.
- Files are stored on the server's private disk (`storage/app/private/media/{uuid}`), never in the web root. The site serves them through `/media-file/{id}` (staff, session stays on the server) and `/media/{key}/{name}` (public).

## API

| Route | Who |
| --- | --- |
| `GET /api/v1/media?folder={id}` or `?q=` | staff; folder contents, or name search; `meta.folders` lists folders for Move to |
| `POST /api/v1/media/folders` | staff; `name`, `parent_id`, `visibility` (top level) |
| `PATCH /api/v1/media/folders/{id}` | owner, top-folder owner, admin; `name`, `visibility` (top level) |
| `DELETE /api/v1/media/folders/{id}` | same; `confirmation: DELETE`; empty folders only |
| `POST /api/v1/media/files` | staff who can open the folder; multipart `file`, `folder_id` |
| `PATCH /api/v1/media/files/{id}` | uploader, top-folder owner, admin; `name`, `folder_id` (null = My files) |
| `DELETE /api/v1/media/files/{id}` | same; `confirmation: DELETE`; to Trash (`media-file`) |
| `GET /api/v1/media/files/{id}/download?inline=1` | staff who can see it |
| `GET /api/v1/public/media/{key}` | anyone, files in public folders only, 300 a minute |

Migration `2027_02_03_100000_create_media_library`. Run `php artisan test --filter=MediaLibraryTest` in `backend/`.

## Legacy import

The old CRM's media folder as a whole is not imported. Files that imported text links to (a typed path in chat, a link in a training article) are copied into a top-level team folder named **Old CRM files** when the import runs with `--media` and `--old-host`, and the text is relinked to them (see [links to the old CRM](legacy-import.md#links-to-the-old-crm); migration `2027_02_05_090000_add_source_key_to_media_files`). Upload anything else the team needs before the old CRM is shut off.
