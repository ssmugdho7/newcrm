import Link from "next/link";
import { Boxes, Search } from "lucide-react";
import { NewPurchasingItem, PurchasingItemRow } from "@/components/purchasing/purchasing-items";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import type { OrderOptions, PurchasingItem } from "@/lib/purchasing";

export const metadata = { title: "Purchasing items" };
const shows = { active: "Offered", retired: "Retired", all: "All" } as const;

export default async function PurchasingItems({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("purchasing.view");
  const editable = can(user, "purchasing.manage");
  const raw = await searchParams;
  const show = raw.show && raw.show in shows ? raw.show : "active";
  const q = (raw.q ?? "").trim().slice(0, 100);
  const category = (raw.category ?? "").trim().slice(0, 80);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ show, q, category }).filter(([, value]) => value));
  const [{ data, meta }, options] = await Promise.all([
    crmApi<Page<PurchasingItem> & { meta: { categories: string[] } }>(`/purchasing-items?${new URLSearchParams({ ...filters, page })}`),
    editable ? crmApi<{ data: OrderOptions }>("/purchase-orders/options").then((result) => result.data) : Promise.resolve(null),
  ]);
  const vendors = options?.vendors.map(({ id, name }) => ({ id, name })) ?? [];
  const pageHref = (next: number) => `/admin/purchasing-items?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Boolean(q || category || show !== "active");
  return <>
    <div className="page-heading"><div><h1>Purchasing items</h1><p>Materials and services you buy, with their usual cost. Add them to purchase orders in one step.</p></div></div>
    {editable && <Panel><NewPurchasingItem vendors={vendors} categories={meta.categories} /></Panel>}
    <Panel>
      <form className="filter-bar" action="/admin/purchasing-items">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search items</span><input name="q" defaultValue={q} placeholder="Search name, code or description…" maxLength={100} /></label>
        {meta.categories.length > 0 && <label className="compact-field">Category<select name="category" defaultValue={category}><option value="">All</option>{meta.categories.map((entry) => <option key={entry} value={entry}>{entry}</option>)}</select></label>}
        <label className="compact-field">Show<select name="show" defaultValue={show}>{Object.entries(shows).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="button secondary">Apply</button>
        {filtered && <Link href="/admin/purchasing-items" className="button ghost">Clear</Link>}
      </form>
      {data.length ? <ul className="tax-rate-list">{data.map((item) => <PurchasingItemRow key={`${item.id}-${item.cost_cents}-${item.active}`} item={item} vendors={vendors} categories={meta.categories} editable={editable} />)}</ul>
        : <div className="empty-state"><Boxes size={28} aria-hidden="true" /><h3>{filtered ? "No items match" : "No purchasing items yet"}</h3><p>{filtered ? "Try another search or filter." : "Add the materials and services you order often."}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label="Item pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
      </nav>}
    </Panel>
  </>;
}
