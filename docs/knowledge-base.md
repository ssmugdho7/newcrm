# Knowledge base and help center

The legacy CRM's knowledge base (`tblknowledge_base`, `tblknowledge_base_groups`) is ported with its public pages. Customers and visitors could read it without signing in (`knowledge_base_without_registration` was on), so the rebuild keeps that.

## Who sees what

| Who | Where | What they see |
| --- | --- | --- |
| Anyone, signed in or not | `/knowledge-base`, `/knowledge-base/category/{slug}`, `/knowledge-base/article/{slug}` (the legacy paths) | Published articles in shown groups that aren't staff-only |
| Customer contacts | Portal → **Help** (`/portal/help`) | The same articles inside the portal |
| Staff with `knowledge_base.view` | Files and guides → **Knowledge base** | Every article, including staff-only articles, drafts and articles in hidden groups |
| Staff with `knowledge_base.manage`, and administrators | Same | Also write, edit, hide and delete articles and groups. Includes `knowledge_base.view` |

The API enforces all of this. The public endpoints only return published articles. A staff-only article, a draft, or an article in a hidden group answers 404 at its public link. The staff endpoints check the grants.

The importer maps legacy staff permissions: `knowledge_base` **view** becomes `knowledge_base.view`, and **create**, **edit** or **delete** becomes `knowledge_base.manage`.

## Articles

- **Title** (up to 191 characters), **group**, **article** (rich text), **Published** (off keeps it as a draft) and **Staff only**.
- The link (slug) is made from the title when the article is created and **never changes**, so links people saved keep working. Duplicates get `-2`, `-3` and so on.
- Staff write in a small editor: bold, italic, headings, lists, quotes and links. Pasted text arrives without formatting.
- **HTML is cleaned on every save and import** (`App\Support\SafeHtml`). Only headings, paragraphs, lists, emphasis, tables, links (http, https, mailto, tel and same-site), https images, images the CRM serves itself (`/content-images/{hash}`) and YouTube or Vimeo players are kept. Scripts, styles, event handlers, forms and other embeds are removed. Outside links open in a new tab with `rel="noopener noreferrer nofollow"`. Pages render the stored HTML as it is, so the cleaner is the safety boundary. The article pages allow https images and those two video players in their Content-Security-Policy, and nothing else.
- Deleting an article asks for typed confirmation and can't be undone.
- Each public read counts one **view**. The legacy view counts (`tblviews_tracking`, `kb_article`) are imported.

## Groups

Name (unique), optional description, color and order. A hidden group hides all its articles from customers and visitors. Only an empty group can be deleted. Its articles must be moved or deleted first.

## Help center

The home page lists each group with its first five articles. Search matches every word in the title or the text. Group pages and search results show 30 articles a page. An article page links to up to six others from its group.

## Not ported

- "Was this article helpful?" voting: the legacy table `tblknowedge_base_article_feedback` has no rows.
- The legacy article fields `question_answers`, `file_name`, `curator`, `benchmark` and `score`: they are empty or unused in production.

## API

| Method | Path | Who |
| --- | --- | --- |
| GET | `/api/v1/public/knowledge-base` (`q`, `group` slug, `page`) | anyone, 120 a minute |
| GET | `/api/v1/public/knowledge-base/articles/{slug}` | anyone, 120 a minute |
| GET | `/api/v1/knowledge-base` (`q`, `group` id, `visibility` = public, staff or hidden, `page`) | `knowledge_base.view` |
| GET | `/api/v1/knowledge-base/articles/{id}` | `knowledge_base.view` |
| POST, PATCH, DELETE | `/api/v1/knowledge-base/articles[/{id}]` | `knowledge_base.manage` |
| POST, PATCH, DELETE | `/api/v1/knowledge-base/groups[/{id}]` | `knowledge_base.manage` |
