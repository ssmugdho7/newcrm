import Link from "next/link";
import { BookOpenCheck, Plus, Search } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { accountLabel, isDay, money, sourceLabels, type EntrySource, type LedgerEntry } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Journal" };
type Listing = { data: LedgerEntry[]; meta: { current_page: number; last_page: number; total: number } };
const notices: Record<string, string> = { deleted: "Entry deleted." };

export default async function Journal({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("accounting.view");
  const raw = await searchParams;
  const source = raw.source && raw.source in sourceLabels ? raw.source as EntrySource : "";
  const from = isDay(raw.from), to = isDay(raw.to);
  const account = raw.account && /^\d{1,15}$/.test(raw.account) ? raw.account : "";
  const q = (raw.q ?? "").trim().slice(0, 100);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ source, from, to, q, account }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Listing>(`/accounting/entries?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/accounting/journal?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Object.keys(filters).length > 0;
  return <>
    <div className="page-heading"><div><h1>Journal</h1><p>Every entry in the books. Invoices, payments and expenses post here by themselves.</p></div>
      {can(user, "accounting.manage") && <div className="heading-actions">
        <Link href="/admin/accounting/journal/new?kind=transfer" className={buttonClass()}><Plus size={16} aria-hidden="true" />Transfer</Link>
        <Link href="/admin/accounting/journal/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />Journal entry</Link></div>}</div>
    <AccountingTabs current="/admin/accounting/journal" />
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{notices[raw.saved]}</p>}
    <Panel>
      <form className="filter-bar expense-filters" action="/admin/accounting/journal">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search entries</span><input name="q" defaultValue={q} placeholder="Search memo or number…" maxLength={100} /></label>
        <label className="compact-field">Kind<select name="source" defaultValue={source}><option value="">All</option>{Object.entries(sourceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="compact-field">From<input type="date" name="from" defaultValue={from} /></label>
        <label className="compact-field">To<input type="date" name="to" defaultValue={to} /></label>
        {account && <input type="hidden" name="account" value={account} />}
        <button className="button secondary">Apply</button>
        {filtered && <Link href="/admin/accounting/journal" className="button ghost">Clear</Link>}
      </form>
      <div className="expense-total"><span>{meta.total} {meta.total === 1 ? "entry" : "entries"}{filtered ? " match" : ""}</span></div>
      {data.length ? <DataTable label="Journal entries"><thead><tr><th>Date</th><th>Entry</th><th>Accounts</th><th className="numeric">Amount</th></tr></thead>
        <tbody>{data.map((entry) => <tr key={entry.id}>
          <td>{formatDay(entry.date)}</td>
          <th scope="row"><Link href={`/admin/accounting/journal/${entry.id}`}>{entry.memo ?? sourceLabels[entry.source_type]}</Link>
            <div><small>{sourceLabels[entry.source_type]}{entry.number ? ` · ${entry.number}` : ""}{entry.customer ? ` · ${entry.customer.name}` : ""}</small></div></th>
          <td><ul className="plain-list">{entry.lines.slice(0, 3).map((line) => <li key={line.id}><small>{line.debit_cents ? "Dr" : "Cr"} {accountLabel(line.account)}</small></li>)}
            {entry.lines.length > 3 && <li><small>and {entry.lines.length - 3} more</small></li>}</ul></td>
          <td className="numeric"><strong>{money(entry.total_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><BookOpenCheck size={28} /><h3>{filtered ? "No entries match" : "No entries yet"}</h3><p>{filtered ? "Try a wider date range or another kind." : "Publish an invoice, record a payment or an expense, or add a journal entry."}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label="Journal pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
      </nav>}
    </Panel>
  </>;
}
