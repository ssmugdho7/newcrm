# Training manuals

Training manuals replace the legacy CRM's `training_manual` module (`tblwiki_books`, `tblwiki_articles`). Articles are grouped into books. Staff read the books shared with them under **Workspace → Training** (`/admin/training`). Books meant for customers also appear as guides on the portal **Help** page.

## Where people see them

- **Staff**: `/admin/training` lists the books they can read, with a search across every article they can read. A book opens at `/admin/training/books/{id}`, and an article at `/admin/training/articles/{id}`. Books with no article they can read are left out.
- **Customers**: the portal Help page (`/portal/help`) shows a **Guides for your project** section under the help articles. Book and article pages are at `/portal/help/guides/{id}` and `/portal/help/guides/article/{id}`, so the Help tab stays selected.

## Access

| Who | Can |
| --- | --- |
| Administrators and staff with **Manage training manuals** (`training.manage`) | See every book and every draft; write, edit and delete books and articles; choose who reads each book. Opening an article doesn't count a view for them. |
| Other staff | Read published articles in books open to **everyone**, books that list them as a reader, and books they created. |
| Customer contacts | Read published articles marked **For customers too** in books set to **Show this book in the customer portal**. |

The API enforces this. A book or article someone can't read answers 404 to them. Routes:

| Route | Who |
| --- | --- |
| `GET /api/v1/training` (`?q=` also returns up to 50 matching articles) | Signed-in staff and customers: only what they can read. Managers also get each book's access settings |
| `GET /api/v1/training/books/{id}` | Anyone who can read the book. Managers also get its readers |
| `GET /api/v1/training/articles/{id}` | Anyone who can read the article. Each open counts a view, except for managers |
| `POST /api/v1/training/books`, `PATCH`/`DELETE /api/v1/training/books/{id}` | `training.manage` |
| `POST /api/v1/training/articles`, `PATCH`/`DELETE /api/v1/training/articles/{id}` | `training.manage` |

## Validation and side effects

- A book needs a name (up to 191 characters). The description is optional (up to 2,000 characters). **Only the people I choose** keeps the chosen readers; readers must be staff accounts. Switching back to **Everyone on the team** clears the list.
- An article needs a title (up to 191 characters), a book and a body. The summary is optional (up to 500 characters); without one, lists show the start of the text. The body is cleaned with the same allow-list as help articles (`App\Support\SafeHtml`) on every save and import.
- **Published** off keeps an article as a draft that only managers see. **For customers too** has no effect unless the book is shown in the portal.
- Deleting asks for typed `DELETE`. Only an empty book can be deleted, so no article is lost by accident. Deleting an article can't be undone.

## Migration

`php artisan crm:import-legacy --only=training` imports books and articles. Run the staff step first.

- A book assigned to **all staff** stays open to everyone. A book assigned to **roles** gets the staff who held those legacy roles as its readers, because the new CRM has no roles. A book assigned to **specific staff** gets those people. The legacy author can always read their own book.
- Books in the legacy **customer area** are shown in the portal. Articles with the `customer_portal` audience are marked for customers. The legacy publish flag and view counter come across.
- Video players other than YouTube and Vimeo become a **Watch the video** link. Mind maps have no text and are skipped with a warning, as are empty articles.
- Staff who could create, edit or delete legacy training books or articles get `training.manage`. The grant is added to their existing permissions, which stay as they are. Readers are only ever added, so readers chosen in the new CRM survive a repeat import.
- Images in legacy articles that load from the old CRM (`https://crm.justsmartchoice.com/uploads/…`, or a relative `uploads/…` path) are copied out of the uploads copy during the import and served by the new CRM at `/content-images/{hash}` (see [legacy import](legacy-import.md#article-images)). Images the import can't find are listed in the report and keep loading from the old CRM, so check the report before the old site is switched off. Video links are left as they are.
- Legacy article bookmarks (3 rows) aren't imported.

In the dry run against the 2026-12-05 export, all 74 books and 60 of the 62 articles were imported. One mind map and one empty article were skipped. Five role-based books got 127 reader entries, and one staff member got `training.manage`.
