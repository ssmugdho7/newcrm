import Link from "next/link";
import { FileQuestion, Plus, Search } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { quoteStatusLabels, quoteTone, type VendorQuote } from "@/lib/vendor-bills";

export const metadata = { title: "Vendor quotes" };
const notices: Record<string, string> = { deleted: "Quote moved to Trash." };

export default async function VendorQuotes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("purchasing.view");
  const raw = await searchParams;
  const status = raw.status && raw.status in quoteStatusLabels ? raw.status : "";
  const q = (raw.q ?? "").trim().slice(0, 100);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ status, q }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Page<VendorQuote>>(`/vendor-quotes?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/vendor-quotes?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Object.keys(filters).length > 0;
  return <>
    <div className="page-heading"><div><h1>Vendor quotes</h1><p>Prices from subcontractors and suppliers. Compare them, accept one and turn it into an order.</p></div>
      {can(user, "purchasing.manage") && <Link href="/admin/vendor-quotes/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />Add quote</Link>}</div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{notices[raw.saved]}</p>}
    <Panel>
      <form className="filter-bar" action="/admin/vendor-quotes">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search quotes</span><input name="q" defaultValue={q} placeholder="Search quote number, title or vendor…" maxLength={100} /></label>
        <label className="compact-field">Status<select name="status" defaultValue={status}><option value="">All</option>{Object.entries(quoteStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="button secondary">Apply</button>
        {filtered && <Link href="/admin/vendor-quotes" className="button ghost">Clear</Link>}
      </form>
      {data.length ? <DataTable label="Vendor quotes"><thead><tr><th>Quote</th><th>Vendor</th><th>Status</th><th>Date</th><th className="numeric">Amount</th></tr></thead>
        <tbody>{data.map((quote) => <tr key={quote.id}>
          <th scope="row"><Link href={`/admin/vendor-quotes/${quote.id}`}>{quote.title}</Link><div><small>{quote.number ?? "No number"}{quote.project ? ` · ${quote.project.name}` : ""}</small></div></th>
          <td>{quote.vendor?.name ?? <span className="muted">—</span>}</td>
          <td><span className={`pill ${quoteTone[quote.status]}`}>{quoteStatusLabels[quote.status]}</span>{quote.expired && <div><small className="field-error">Expired</small></div>}</td>
          <td>{quote.quoted_on ? formatDay(quote.quoted_on) : <span className="muted">—</span>}</td>
          <td className="numeric"><strong>{usd(quote.amount_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><FileQuestion size={28} aria-hidden="true" /><h3>{filtered ? "No quotes match" : "No vendor quotes yet"}</h3><p>{filtered ? "Try another search or status." : "Add a quote when a subcontractor or supplier prices a job."}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label="Quote pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
      </nav>}
    </Panel>
  </>;
}
