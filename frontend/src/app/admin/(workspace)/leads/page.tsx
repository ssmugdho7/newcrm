import Link from "next/link";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { ChevronLeft, ChevronRight, Columns3, List, Plus, Search, Settings2, FileInput, Upload } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { LeadTable } from "@/components/lead-table";
import { LeadBoard, type BoardColumn } from "@/components/lead-board";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, isLeadStatus, type Page, type Lead } from "@/lib/crm";
import { leadCatalog } from "@/lib/leads-server";

export const generateMetadata = translatedTitle("Leads");
type Query = Record<string, string | string[] | undefined>;

export default async function Leads({ searchParams }: { searchParams: Promise<Query> }) {
  const t = await getT();
  const [user, catalog] = await Promise.all([requireUser("staff"), leadCatalog()]);
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100).trim() : "";
  const status = typeof params.status === "string" && isLeadStatus(params.status) ? params.status : "";
  const page = typeof params.page === "string" && /^\d{1,6}$/.test(params.page) ? Math.max(1, Number(params.page)) : 1;
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (status) query.set("status", status);
  function pageUrl(number: number) {
    const target = new URLSearchParams(query);
    if (number > 1) target.set("page", String(number));
    return "/admin/leads" + (target.size ? `?${target}` : "");
  }
  const board = params.view === "board";
  const viewUrl = (view: "list" | "board") => {
    const target = new URLSearchParams(q ? { q } : {});
    if (view === "board") target.set("view", "board"); else if (status) target.set("status", status);
    return "/admin/leads" + (target.size ? `?${target}` : "");
  };
  const heading = <div className="page-heading">
    <div><p className="eyebrow">{t("Pipeline")}</p><h1>{t("Leads")}</h1><p>{t("Find inquiries, review assignments and update progress.")}</p></div>
    <div className="page-actions">
      <nav className="segmented" aria-label={t("Lead view")}>
        <Link href={viewUrl("list")} aria-current={!board ? "page" : undefined}><List size={16} aria-hidden="true" /> {t("List")}</Link>
        <Link href={viewUrl("board")} aria-current={board ? "page" : undefined}><Columns3 size={16} aria-hidden="true" /> {t("Board")}</Link>
      </nav>
      {user.role === "admin" && <Link className={buttonClass()} href="/admin/lead-settings"><Settings2 size={16} aria-hidden="true" /> {t("Statuses")}</Link>}
        {user.role === "admin" && <Link className={buttonClass()} href="/admin/lead-forms"><FileInput size={16} aria-hidden="true" /> {t("Web forms")}</Link>}
        {user.role === "admin" && <Link className={buttonClass()} href="/admin/leads/import"><Upload size={16} aria-hidden="true" /> {t("Import")}</Link>}
      <Link className={buttonClass({ variant: "primary" })} href="/admin/leads/new"><Plus size={18} /> {t("New lead")}</Link>
    </div>
  </div>;

  if (board) {
    // One request per status keeps the board on the same visibility rules as the list.
    const columns: BoardColumn[] = await Promise.all(catalog.statuses.map(async ({ key: value }) => {
      const columnQuery = new URLSearchParams(q ? { q } : {});
      columnQuery.set("status", value);
      const result = await crmApi<Page<Lead>>(`/leads?${columnQuery}`);
      return { status: value, leads: result.data, total: result.meta.total };
    }));
    return <>
      {heading}
      <form action="/admin/leads" className="filter-bar board-filter">
        <input type="hidden" name="view" value="board" />
        <label className="search-field"><Search size={18} /><span className="visually-hidden">{t("Search leads")}</span><input name="q" defaultValue={q} placeholder={t("Search leads…")} maxLength={100} /></label>
        <Button>{t("Search")}</Button>
        {q && <Link href="/admin/leads?view=board" className={buttonClass({ variant: "ghost", className: "text-button" })}>{t("Clear")}</Link>}
      </form>
      <LeadBoard key={columns.map((column) => column.leads.map((lead) => `${lead.id}:${lead.status}`).join()).join("|")} columns={columns} query={q} catalog={catalog} />
    </>;
  }

  const apiQuery = new URLSearchParams(query);
  apiQuery.set("page", String(page));
  const { data, meta } = await crmApi<Page<Lead>>(`/leads?${apiQuery}`);
  return <>
    {heading}
    {params.created === "1" && <p className="notice success" role="status">{t("Lead created successfully.")}</p>}
    <Panel>
      <form action="/admin/leads" className="filter-bar">
        <label className="search-field"><Search size={18} /><span className="visually-hidden">{t("Search leads")}</span><input name="q" defaultValue={q} placeholder={t("Search leads…")} maxLength={100} /></label>
        <div className="field"><AutoSubmitSelect name="status" aria-label={t("Filter by status")} defaultValue={status}>
          <option value="">{t("All statuses")}</option>
          {catalog.statuses.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}
        </AutoSubmitSelect></div>
        <Button>{t("Search")}</Button>
        {(q || status) && <Link href="/admin/leads" className={buttonClass({ variant: "ghost", className: "text-button" })}>{t("Clear")}</Link>}
      </form>
      <LeadTable leads={data} catalog={catalog} editable canDelete={can(user, "leads.delete")} canConvert={can(user, "customers.manage")} />
      <div className="table-footer"><span>{meta.total} {meta.total === 1 ? t("lead") : t("leads")}</span>
        {meta.last_page > 1 && <nav className="pager" aria-label={t("Lead pages")}>
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageUrl(meta.current_page - 1)}><ChevronLeft size={15} /> {t("Previous")}</Link>}
          <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageUrl(meta.current_page + 1)}>{t("Next")} <ChevronRight size={15} /></Link>}
        </nav>}
      </div>
    </Panel>
  </>;
}
