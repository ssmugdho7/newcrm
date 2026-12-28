import Link from "@/platform/link";
import { BookOpen, ExternalLink, FolderTree, Plus, Search } from "lucide-react";
import { GroupSwatch } from "@/components/knowledge-base/reader";
import { buttonClass, DataTable, Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, formatDate } from "@/lib/crm";
import type { KbList } from "@/lib/knowledge-base";

const views = { all: "All", public: "Public", staff: "Staff only", hidden: "Drafts" } as const;
type View = keyof typeof views;

export const generateMetadata = translatedTitle("Knowledge base");

export default async function KnowledgeBase({ searchParams }: { searchParams: Promise<{ q?: string; group?: string; view?: string; page?: string }> }) {
  const t = await getT();
  const user = await requirePermission("knowledge_base.view");
  const { q, group: rawGroup, view: rawView, page } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const group = typeof rawGroup === "string" && /^\d{1,15}$/.test(rawGroup) ? rawGroup : "";
  const view: View = rawView && rawView in views ? rawView as View : "all";
  const number = typeof page === "string" && /^\d{1,5}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const params = new URLSearchParams({ page: String(number) });
  if (search) params.set("q", search);
  if (group) params.set("group", group);
  if (view !== "all") params.set("visibility", view);
  const list = await crmApi<KbList>(`/knowledge-base?${params}`);
  const href = (next: { view?: View; group?: string; page?: number }) => {
    const query = new URLSearchParams();
    const target = next.view ?? view;
    const targetGroup = next.group ?? group;
    if (target !== "all") query.set("view", target);
    if (targetGroup) query.set("group", targetGroup);
    if (search) query.set("q", search);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    const text = query.toString();
    return `/admin/knowledge-base${text ? `?${text}` : ""}`;
  };
  const manage = can(user, "knowledge_base.manage");
  return <>
    <div className="page-heading"><div><h1>{t("Knowledge base")}</h1><p>{t("Help articles for customers and the team. Public articles also appear in the customer portal and on the help center.")}</p></div>
      <span className="heading-actions">
        <Link href="/knowledge-base" className={buttonClass()} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden="true" />{t("Help center")}</Link>
        <Link href="/admin/knowledge-base/groups" className={buttonClass()}><FolderTree size={16} aria-hidden="true" />{t("Groups")}</Link>
        {manage && <Link href={`/admin/knowledge-base/new${group ? `?group=${group}` : ""}`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New article")}</Link>}
      </span></div>
    <div className="filter-bar sales-filters">
      <nav className="segmented scroll-x" aria-label={t("Article views")}>
        {(Object.keys(views) as View[]).map((key) => <Link key={key} href={href({ view: key, page: 1 })} className={key === view ? "active" : undefined} aria-current={key === view ? "page" : undefined}>{t(views[key])}</Link>)}
      </nav>
      <form action="/admin/knowledge-base" className="search-inline">
        {view !== "all" && <input type="hidden" name="view" value={view} />}
        <label className="select-inline"><span className="visually-hidden">{t("Group")}</span>
          <select name="group" defaultValue={group}>
            <option value="">{t("All groups")}</option>
            {list.groups.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.articles_count})</option>)}
          </select></label>
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search articles")}</span>
          <input name="q" defaultValue={search} placeholder={t("Search titles and text…")} maxLength={100} /></label>
        <button className={buttonClass()}>{t("Search")}</button>
      </form>
    </div>
    <Panel>
      {list.data.length ? <DataTable label={t("Articles")}><thead><tr><th>{t("Article")}</th><th>{t("Group")}</th><th>{t("Visibility")}</th><th className="numeric">{t("Views")}</th><th>{t("Updated")}</th></tr></thead>
        <tbody>{list.data.map((article) => <tr key={article.id}>
          <th scope="row"><Link href={`/admin/knowledge-base/${article.id}`}>{article.subject}</Link><div><small className="muted kb-excerpt">{article.excerpt}</small></div></th>
          <td><span className="kb-group-name"><GroupSwatch color={article.group.color} />{article.group.name}</span></td>
          <td>{article.public ? <span className="pill pill-completed">{t("Public")}</span> : article.staff_only ? <span className="pill">{t("Staff only")}</span> : <span className="pill pill-draft">{article.active ? t("Group hidden") : t("Draft")}</span>}</td>
          <td className="numeric">{article.views.toLocaleString("en-US")}</td>
          <td>{article.updated_at ? formatDate(article.updated_at, t.locale) : "—"}</td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><BookOpen size={28} aria-hidden="true" /><h3>{t("No articles found")}</h3><p>{search ? t("Try other words or another group.") : manage ? t("Write the first article for this group.") : t("Articles will appear here.")}</p></div>}
      {list.meta.last_page > 1 && <nav className="table-footer" data-rows={list.meta.total} data-pages={list.meta.last_page} aria-label={t("Pages")}>
        {list.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href({ page: list.meta.current_page - 1 })}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: list.meta.current_page, last_page: list.meta.last_page })} · {t("{total} articles", { total: list.meta.total })}</span>
        {list.meta.current_page < list.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href({ page: list.meta.current_page + 1 })}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </>;
}
