# Site photos and sign-offs

Replaces the legacy project signature, task signature and signature photo add-ons. Shown on each project page in the staff workspace and in the customer portal.

## Access

- Staff who can see the project (project members, or anyone with **Manage projects**) see every photo, upload photos, share or unshare them with the customer, and add a staff sign-off.
- A photo is deleted by the person who uploaded it or by someone with **Manage projects**. Deleting is permanent and asks for `DELETE`.
- Customer contacts with the Projects portal right see a project only when it's visible in the portal, see only the photos staff shared, and can sign off the project or one of its portal-visible tasks.
- Photos stream through the signed-in session (`/project-photo/staff|portal/{project}/{photo}`); the API checks the same rules for every image. There are no public photo links. The gallery loads small copies (`?size=thumb`, 640 px wide, made on first view and kept next to the original); opening a photo loads the original. The newest 12 show first and the rest, up to 500, open on request.

## Photos

JPEG, PNG or WebP, up to 3 MB from the browser (the API accepts up to 5 MB and checks the file is a real image). On a phone the picker opens the camera. Each photo has an optional caption and task, and starts as staff only unless "Share with the customer" is ticked. Uploads and deletions show in the project activity.

## Sign-offs

A sign-off records the typed full name, a drawn signature (PNG, checked on the server like contract signatures), optional notes, the project or task it covers, who signed (staff or customer), the time and the signer's IP address. Staff see the IP; customers don't. Sign-offs can't be edited or deleted. A customer sign-off notifies the project team (bell, and email for those who turned it on) and both kinds appear in the project activity.

## Legacy import

The `signoffs` import step brings over `tblproject_signatures` (signature from the stored PNG or its file), signed rows of `tbltask_signature_signers` (the data URL in the row, or the task's image in `tblsignature_images`), and `tblproject_signature_images` as shared project photos. Rows without an imported project or task, or without a readable PNG, are listed as skipped. The `files` step adds the pictures from each legacy project's Files tab (see [importing](legacy-import.md)).

## API

Under `/api/v1`, behind `auth:sanctum`, listed in `AccessMatrixTest`:

- Staff: `GET projects/{project}/field`, `POST projects/{project}/photos`, `GET|PATCH|DELETE projects/{project}/photos/{photo}`, `POST projects/{project}/signoffs`
- Portal: `GET portal/projects/{project}/field`, `GET portal/projects/{project}/photos/{photo}`, `POST portal/projects/{project}/signoffs` (10 a minute)
