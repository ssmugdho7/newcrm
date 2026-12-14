import Link from "next/link";
import { Plus, ReceiptText, Search } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { accountLabel, money, type CheckOptions, type LedgerCheck } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Checks" };
type Listing = { data: LedgerCheck[]; meta: { current_page: number; last_page: number; total: number } & CheckOptions };

export default async function Checks({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("accounting.view");
  const raw = await searchParams;
  const status = raw.status === "issued" || raw.status === "void" ? raw.status : "";
  const account = raw.account && /^\d{1,15}$/.test(raw.account) ? raw.account : "";
  const q = (raw.q ?? "").trim().slice(0, 100);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ status, account, q }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Listing>(`/accounting/checks?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/accounting/checks?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Object.keys(filters).length > 0;
  return <>
    <div className="page-heading"><div><h1>Checks</h1><p>Write and print checks from a bank account. Each one posts to the books by itself.</p></div>
      {can(user, "accounting.manage") && <div className="heading-actions">
        <Link href="/admin/accounting/checks/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />Write check</Link></div>}</div>
    <AccountingTabs current="/admin/accounting/checks" />
    <Panel>
      <form className="filter-bar expense-filters" action="/admin/accounting/checks">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search checks</span><input name="q" defaultValue={q} placeholder="Search payee, memo or number…" maxLength={100} /></label>
        {meta.banks.length > 1 && <label className="compact-field">Account<select name="account" defaultValue={account}><option value="">All</option>{meta.banks.map((bank) => <option key={bank.id} value={bank.id}>{accountLabel(bank)}</option>)}</select></label>}
        <label className="compact-field">Status<select name="status" defaultValue={status}><option value="">All</option><option value="issued">Written</option><option value="void">Void</option></select></label>
        <button className="button secondary">Apply</button>
        {filtered && <Link href="/admin/accounting/checks" className="button ghost">Clear</Link>}
      </form>
      <div className="expense-total"><span>{meta.total} {meta.total === 1 ? "check" : "checks"}{filtered ? " match" : ""}</span></div>
      {data.length ? <DataTable label="Checks"><thead><tr><th>Number</th><th>Pay to</th><th>Date</th><th className="numeric">Amount</th></tr></thead>
        <tbody>{data.map((check) => <tr key={check.id} className={check.status === "void" ? "muted-row" : undefined}>
          <td><Link href={`/admin/accounting/checks/${check.id}`}>{check.check_number}</Link></td>
          <th scope="row"><Link href={`/admin/accounting/checks/${check.id}`}>{check.payee}</Link>{check.status === "void" && <small className="pill">Void</small>}
            <div><small>{check.bank ? accountLabel(check.bank) : ""}{check.memo ? ` · ${check.memo}` : ""}</small></div></th>
          <td>{formatDay(check.date)}</td>
          <td className="numeric"><strong>{check.status === "void" ? <s>{money(check.amount_cents)}</s> : money(check.amount_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><ReceiptText size={28} /><h3>{filtered ? "No checks match" : "No checks yet"}</h3><p>{filtered ? "Try another search." : "Write a check to pay a vendor, rent or anything else from the bank."}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label="Check pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
      </nav>}
    </Panel>
  </>;
}
