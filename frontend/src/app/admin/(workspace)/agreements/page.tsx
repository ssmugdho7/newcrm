import { TagFilter } from "@/components/tags/tag-filter";
import { tagParam } from "@/lib/record-tags";
import Link from "next/link";
import { FileText, Plus, Search } from "lucide-react";
import { AgreementList } from "@/components/agreements/agreement-view";
import { Button, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { Agreement } from "@/lib/agreements";
import { can, type Page } from "@/lib/crm";

const views = {
  all: { label: "All", query: {} },
  contracts: { label: "Contracts", query: { kind: "contract" } },
  proposals: { label: "Proposals", query: { kind: "proposal" } },
  waiting: { label: "Awaiting signature", query: { status: "sent" } },
  accepted: { label: "Accepted", query: { status: "accepted" } },
  drafts: { label: "Drafts", query: { status: "draft" } },
} as const;
type View = keyof typeof views;

export const generateMetadata = translatedTitle("Contracts and proposals");

export default async function Agreements({ searchParams }: { searchParams: Promise<{ page?: string; view?: string; q?: string; tag?: string }> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const { page, view: rawView, q, tag: rawTag } = await searchParams;
  const tag = tagParam(rawTag);
  const view: View = rawView && rawView in views ? rawView as View : "all";
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const number = typeof page === "string" && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const params = new URLSearchParams({ ...views[view].query, page: String(number), ...(search ? { q: search } : {}), ...(tag ? { tag } : {}) });
  const records = await crmApi<Page<Agreement>>(`/agreements?${params}`);
  const href = (next: { view?: View; page?: number }) => {
    const query = new URLSearchParams();
    const target = next.view ?? view;
    if (target !== "all") query.set("view", target);
    if (search) query.set("q", search);
    if (tag) query.set("tag", tag);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    const text = query.toString();
    return `/admin/agreements${text ? `?${text}` : ""}`;
  };
  return <>
    <div className="page-heading"><div><h1>{t("Contracts and proposals")}</h1><p>{t("Write them, send them, and see who has signed.")}</p></div>
      <span className="heading-actions">
        <Link href="/admin/agreements/templates" className={buttonClass()}><FileText size={16} aria-hidden="true" />{t("Templates")}</Link>
      {can(user, "sales.manage") && <>
        <Link href="/admin/agreements/new?kind=proposal" className={buttonClass()}><Plus size={16} aria-hidden="true" />{t("New proposal")}</Link>
        <Link href="/admin/agreements/new?kind=contract" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New contract")}</Link>
      </>}</span></div>
    <div className="filter-bar sales-filters">
      <nav className="segmented scroll-x" aria-label={t("Agreement views")}>
        {(Object.keys(views) as View[]).map((key) => <Link key={key} href={href({ view: key })} className={key === view ? "active" : undefined} aria-current={key === view ? "page" : undefined}>{t(views[key].label)}</Link>)}
      </nav>
      <form action="/admin/agreements" className="search-inline">
        {view !== "all" && <input type="hidden" name="view" value={view} />}
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search contracts and proposals")}</span>
          <input name="q" defaultValue={search} placeholder={t("Search title, customer, lead or number…")} maxLength={100} /></label>
        <TagFilter list="agreements" value={tag} />
        <Button type="submit" size="compact">{t("Apply")}</Button>
      </form>
    </div>
    <AgreementList records={records} base="/admin/agreements" pageHref={(next) => href({ page: next })} staff />
  </>;
}
