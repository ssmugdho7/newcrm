import Link from "@/platform/link";
import { Search, Upload } from "lucide-react";
import { PriceGroups, PriceItems } from "@/components/sales/price-list";
import { buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { PriceListPage } from "@/lib/price-list";

export const generateMetadata = translatedTitle("Price list");

const statuses = { active: "Offered", inactive: "Retired", all: "All" } as const;
type Status = keyof typeof statuses;

/** Anyone who sees sales can read the price list; sales managers change it. */
export default async function PriceList({ searchParams }: { searchParams: Promise<{ q?: string; group?: string; status?: string; page?: string }> }) {
  const t = await getT();
  await requirePermission("sales.view");
  const { q, group: rawGroup, status: rawStatus, page } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const group = typeof rawGroup === "string" && /^\d{1,15}$/.test(rawGroup) ? rawGroup : "";
  const status: Status = rawStatus && rawStatus in statuses ? rawStatus as Status : "active";
  const number = typeof page === "string" && /^\d{1,5}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const query = (next: number) => {
    const params = new URLSearchParams({ page: String(next) });
    if (search) params.set("q", search);
    if (group) params.set("group", group);
    if (status !== "active") params.set("status", status);
    return params;
  };
  const result = await crmApi<PriceListPage>(`/sales/items?${query(number)}&per_page=50`);
  const href = (next: number) => `/admin/sales/items?${query(next)}`;
  return <>
    <Link href="/admin/sales" className="back-link">{t("Back to sales")}</Link>
    <div className="page-heading"><div><h1>{t("Price list")}</h1><p>{t("Saved items to add to estimates and invoices. Adding one copies its text and price into the document, so later changes here never alter sent documents.")}</p></div>
      {result.can_manage && <div className="page-actions"><Link className={buttonClass()} href="/admin/sales/items/import"><Upload size={16} aria-hidden="true" /> {t("Import from a file")}</Link></div>}</div>
    <form className="kb-search price-list-filters" role="search" action="/admin/sales/items">
      <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">{t("Search the price list")}</span>
        <input name="q" type="search" defaultValue={search} placeholder={t("Search the price list")} maxLength={100} /></label>
      <label className="field"><span className="visually-hidden">{t("Group")}</span><select name="group" defaultValue={group}>
        <option value="">{t("All groups")}</option>{result.groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}<option value="0">{t("No group")}</option></select></label>
      <label className="field"><span className="visually-hidden">{t("Status")}</span><select name="status" defaultValue={status}>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
      <button className={buttonClass({ variant: "primary" })}>{t("Filter")}</button>
    </form>
    <p className="kb-result-count" role="status">{result.meta.total} {result.meta.total === 1 ? t("item") : t("items")}.</p>
    <div className="price-list-layout">
      <div><PriceItems items={result.data} groups={result.groups} editable={result.can_manage} />
        {result.meta.last_page > 1 && <nav className="table-footer" data-rows={result.meta.total} data-pages={result.meta.last_page} aria-label={t("Pages")}>
          {result.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(result.meta.current_page - 1)}>{t("Previous")}</Link>}
          <span>{t("Page {current_page} of {last_page}", { current_page: result.meta.current_page, last_page: result.meta.last_page })}</span>
          {result.meta.current_page < result.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(result.meta.current_page + 1)}>{t("Next")}</Link>}
        </nav>}</div>
      {result.can_manage && <PriceGroups groups={result.groups} />}
    </div>
  </>;
}
