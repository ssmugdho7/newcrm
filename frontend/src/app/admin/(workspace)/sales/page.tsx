import { TagFilter } from "@/components/tags/tag-filter";
import { tagParam } from "@/lib/record-tags";
import Link from "next/link";
import { Plus, Search, Settings2, Tags } from "lucide-react";
import { SalesList } from "@/components/sales/sales-view";
import { Button, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import type { SalesDocument } from "@/lib/sales";

const views = {
  all: { label: "All", query: {} },
  estimates: { label: "Estimates", query: { kind: "estimate" } },
  invoices: { label: "Invoices", query: { kind: "invoice" } },
  credits: { label: "Credit notes", query: { kind: "credit_note" } },
  due: { label: "Awaiting payment", query: { payment: "due" } },
  overdue: { label: "Overdue", query: { payment: "overdue" } },
  paid: { label: "Paid", query: { payment: "paid" } },
  drafts: { label: "Drafts", query: { status: "draft" } },
} as const;
type View = keyof typeof views;

export const generateMetadata = translatedTitle("Sales");

export default async function Sales({ searchParams }: { searchParams: Promise<{ page?: string; view?: string; q?: string; tag?: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const { page, view: rawView, q, tag: rawTag } = await searchParams;
  const tag = tagParam(rawTag);
  const view: View = rawView && rawView in views ? rawView as View : "all";
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const number = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const params = new URLSearchParams({ ...views[view].query, page: String(number), ...(search ? { q: search } : {}), ...(tag ? { tag } : {}) });
  const [records, due, overdue] = await Promise.all([
    crmApi<Page<SalesDocument>>(`/sales/documents?${params}`),
    crmApi<Page<SalesDocument>>("/sales/documents?payment=due").then((r) => r.meta.total).catch(() => null),
    crmApi<Page<SalesDocument>>("/sales/documents?payment=overdue").then((r) => r.meta.total).catch(() => null),
  ]);
  const href = (next: { view?: View; page?: number }) => {
    const query = new URLSearchParams();
    const target = next.view ?? view;
    if (target !== "all") query.set("view", target);
    if (search) query.set("q", search);
    if (tag) query.set("tag", tag);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    const text = query.toString();
    return `/admin/sales${text ? `?${text}` : ""}`;
  };
  const counts: Partial<Record<View, number | null>> = { due, overdue };
  return <>
    <div className="page-heading"><div><h1>{t("Sales")}</h1><p>{t("Estimates and invoices, what's been paid and what's still owed.")}</p></div>
      <div className="heading-actions"><Link href="/admin/sales/settings" className={buttonClass()}><Settings2 size={16} aria-hidden="true" />{t("Sales settings")}</Link><Link href="/admin/sales/items" className={buttonClass()}><Tags size={16} aria-hidden="true" />{t("Price list")}</Link>
        {can(user, "sales.manage") && <Link href="/admin/sales/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New document")}</Link>}</div></div>
    <div className="filter-bar sales-filters">
      <nav className="segmented scroll-x" aria-label={t("Sales views")}>
        {(Object.keys(views) as View[]).map((key) => <Link key={key} href={href({ view: key })} className={key === view ? "active" : undefined} aria-current={key === view ? "page" : undefined}>
          {t(views[key].label)}{counts[key] ? <span className={`count${key === "overdue" ? " alert" : ""}`}>{counts[key]}</span> : null}</Link>)}
      </nav>
      <form action="/admin/sales" className="search-inline">
        {view !== "all" && <input type="hidden" name="view" value={view} />}
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search documents")}</span>
          <input name="q" defaultValue={search} placeholder={t("Search title, customer or number…")} maxLength={100} /></label>
        <TagFilter list="sales" value={tag} />
        <Button type="submit" size="compact">{t("Apply")}</Button>
      </form>
    </div>
    <SalesList records={records} base="/admin/sales" pageHref={(next) => href({ page: next })} />
  </>;
}
