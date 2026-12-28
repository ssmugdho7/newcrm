import Link from "@/platform/link";
import { Plus, ReceiptText, Search } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can, type Page } from "@/lib/crm";
import { formatDay, usd } from "@/lib/sales";
import { billFilterLabels, billStateLabels, billTone, type VendorBill } from "@/lib/vendor-bills";

export const generateMetadata = translatedTitle("Vendor bills");
const notices: Record<string, string> = { deleted: "Bill moved to Trash." };

export default async function VendorBills({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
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
    <div className="page-heading"><div><h1>{t("Vendor bills")}</h1><p>{t("What you owe subcontractors and suppliers, when it's due and what you've paid.")}</p></div>
      {can(user, "purchasing.manage") && <Link href="/admin/vendor-bills/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Add bill")}</Link>}</div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{t(notices[raw.saved])}</p>}
    <dl className="sales-facts"><div><dt>{t("Still owed")}</dt><dd>{usd(meta.owed_cents)}</dd></div><div><dt>{t("Overdue")}</dt><dd>{usd(meta.overdue_cents)}</dd></div></dl>
    <Panel>
      <form className="filter-bar" action="/admin/vendor-bills">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search bills")}</span><input name="q" defaultValue={q} placeholder={t("Search bill number, title or vendor…")} maxLength={100} /></label>
        <label className="compact-field">{t("Show")}<select name="state" defaultValue={state}><option value="">{t("All")}</option>{Object.entries(billFilterLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <button className="button secondary">{t("Apply")}</button>
        {filtered && <Link href="/admin/vendor-bills" className="button ghost">{t("Clear")}</Link>}
      </form>
      {data.length ? <DataTable label={t("Vendor bills")}><thead><tr><th>{t("Bill")}</th><th>{t("Vendor")}</th><th>{t("Status")}</th><th>{t("Due")}</th><th className="numeric">{t("Balance")}</th></tr></thead>
        <tbody>{data.map((bill) => <tr key={bill.id}>
          <th scope="row"><Link href={`/admin/vendor-bills/${bill.id}`}>{bill.title}</Link><div><small>{bill.number ?? t("No number")}{bill.project ? ` · ${bill.project.name}` : ""}</small></div></th>
          <td>{bill.vendor?.name ?? <span className="muted">—</span>}</td>
          <td><span className={`pill ${billTone[bill.state]}`}>{t(billStateLabels[bill.state])}</span>{bill.overdue && <div><small className="field-error">{t("Overdue")}</small></div>}</td>
          <td>{bill.due_on ? formatDay(bill.due_on, undefined, t.locale) : <span className="muted">—</span>}</td>
          <td className="numeric"><strong>{usd(bill.balance_cents)}</strong><div><small className="muted">{t("of {amount}", { amount: usd(bill.amount_cents) })}</small></div></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><ReceiptText size={28} aria-hidden="true" /><h3>{filtered ? t("No bills match") : t("No vendor bills yet")}</h3><p>{filtered ? t("Try another search or filter.") : t("Add a bill when a subcontractor or supplier invoices you.")}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" data-rows={meta.total} data-pages={meta.last_page} aria-label={t("Bill pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </>;
}
