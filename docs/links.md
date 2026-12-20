# Links

**Links** (`/admin/links`) is the team's list of suppliers, websites and phone numbers, like the legacy bookmarks. Each one has a name and at least one way to use it (web address, phone, email or note), plus an optional group and tags. Staff can search all of it or pick a group.

## Access

| | Who |
| --- | --- |
| See and search links | All staff. Customers get 403. |
| Add a link | All staff |
| Change or delete a link | Whoever added it, and administrators |
| A link marked **Only I can see it** | Only whoever added it. Everyone else, administrators included, gets 404. |

An administrator can't make someone else's link private, because it would disappear for them.

## Rules

- A web address can be typed without `https://`. Only `http` and `https` addresses are kept, without a user name in them, and they open in a new tab.
- Up to 20 tags of 40 characters. Repeats are dropped, ignoring capitals.
- Deleting asks for DELETE typed and is permanent.

Routes: `GET` and `POST /api/v1/links`, `PATCH` and `DELETE /api/v1/links/{link}` (body `confirmation: DELETE`). Run `php artisan test --filter=StaffLinkTest` in `backend/`.

## Import

`crm:import-legacy` (alone with `--only=bookmarks`) brings:

- Every bookmark (`tblbookmarks`) with its location as the group, its tags, trade and vendor type as tags, who added it, and "only me" as private. When the address box held something else, such as a name, it goes into the notes; "N/A" is dropped.
- Sidebar links (`tblsmart_choice_links`) that are on and lead outside the old CRM. Links to the old CRM's own pages stay behind. A link limited to some roles or people becomes private to whoever added it, who can open it to everyone.

Documents attached to bookmarks are not imported; the report counts them. A repeat run updates the same links and overwrites changes made to them here.
