import Link from "next/link";
import { Plus, ReceiptText, Search } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { billFilterLabels, billStateLabels, billTone, type VendorBill } from "@/lib/vendor-bills";

export const metadata = { title: "Vendor bills" };
const notices: Record<string, string> = { deleted: "Bill moved to Trash." };

export default async function VendorBills({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("purchasing.view");
  const raw = await searchParams;
  const state = raw.state && raw.state in billFilterLabels ? raw.state : "";
  const q = (raw.q ?? "").trim().slice(0, 100);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ state, q }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Page<VendorBill> & { meta: { owed_cents: number; overdue_cents: number } }>(`/vendor-bills?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/vendor-bills?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Object.keys(filters).length > 0;
  return <>
    <div className="page-heading"><div><h1>Vendor bills</h1><p>What you owe subcontractors and suppliers, when it&apos;s due and what you&apos;ve paid.</p></div>
      {can(user, "purchasing.manage") && <Link href="/admin/vendor-bills/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />Add bill</Link>}</div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{notices[raw.saved]}</p>}
    <dl className="sales-facts"><div><dt>Still owed</dt><dd>{usd(meta.owed_cents)}</dd></div><div><dt>Overdue</dt><dd>{usd(meta.overdue_cents)}</dd></div></dl>
    <Panel>
      <form className="filter-bar" action="/admin/vendor-bills">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search bills</span><input name="q" defaultValue={q} placeholder="Search bill number, title or vendor…" maxLength={100} /></label>
        <label className="compact-field">Show<select name="state" defaultValue={state}><option value="">All</option>{Object.entries(billFilterLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="button secondary">Apply</button>
        {filtered && <Link href="/admin/vendor-bills" className="button ghost">Clear</Link>}
      </form>
      {data.length ? <DataTable label="Vendor bills"><thead><tr><th>Bill</th><th>Vendor</th><th>Status</th><th>Due</th><th className="numeric">Balance</th></tr></thead>
        <tbody>{data.map((bill) => <tr key={bill.id}>
          <th scope="row"><Link href={`/admin/vendor-bills/${bill.id}`}>{bill.title}</Link><div><small>{bill.number ?? "No number"}{bill.project ? ` · ${bill.project.name}` : ""}</small></div></th>
          <td>{bill.vendor?.name ?? <span className="muted">—</span>}</td>
          <td><span className={`pill ${billTone[bill.state]}`}>{billStateLabels[bill.state]}</span>{bill.overdue && <div><small className="field-error">Overdue</small></div>}</td>
          <td>{bill.due_on ? formatDay(bill.due_on) : <span className="muted">—</span>}</td>
          <td className="numeric"><strong>{usd(bill.balance_cents)}</strong><div><small className="muted">of {usd(bill.amount_cents)}</small></div></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><ReceiptText size={28} aria-hidden="true" /><h3>{filtered ? "No bills match" : "No vendor bills yet"}</h3><p>{filtered ? "Try another search or filter." : "Add a bill when a subcontractor or supplier invoices you."}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label="Bill pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
      </nav>}
    </Panel>
  </>;
}
