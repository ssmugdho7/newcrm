import Link from "@/platform/link";
import { Plus, ReceiptText, Search } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { accountLabel, money, type CheckOptions, type LedgerCheck } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Checks");
type Listing = { data: LedgerCheck[]; meta: { current_page: number; last_page: number; total: number } & CheckOptions };

export default async function Checks({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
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
    <div className="page-heading"><div><h1>{t("Checks")}</h1><p>{t("Write and print checks from a bank account. Each one posts to the books by itself.")}</p></div>
      {can(user, "accounting.manage") && <div className="heading-actions">
        <Link href="/admin/accounting/checks/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Write check")}</Link></div>}</div>
    <AccountingTabs current="/admin/accounting/checks" />
    <Panel>
      <form className="filter-bar expense-filters" action="/admin/accounting/checks">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search checks")}</span><input name="q" defaultValue={q} placeholder={t("Search payee, memo or number…")} maxLength={100} /></label>
        {meta.banks.length > 1 && <label className="compact-field">{t("Account")}<select name="account" defaultValue={account}><option value="">{t("All")}</option>{meta.banks.map((bank) => <option key={bank.id} value={bank.id}>{accountLabel(bank)}</option>)}</select></label>}
        <label className="compact-field">{t("Status")}<select name="status" defaultValue={status}><option value="">{t("All")}</option><option value="issued">{t("Written")}</option><option value="void">{t("Void")}</option></select></label>
        <button className="button secondary">{t("Apply")}</button>
        {filtered && <Link href="/admin/accounting/checks" className="button ghost">{t("Clear")}</Link>}
      </form>
      <div className="expense-total"><span>{meta.total} {meta.total === 1 ? t("check") : t("checks")}{filtered ? ` ${t("match")}` : ""}</span></div>
      {data.length ? <DataTable label={t("Checks")}><thead><tr><th>{t("Number")}</th><th>{t("Pay to")}</th><th>{t("Date")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
        <tbody>{data.map((check) => <tr key={check.id} className={check.status === "void" ? "muted-row" : undefined}>
          <td><Link href={`/admin/accounting/checks/${check.id}`}>{check.check_number}</Link></td>
          <th scope="row"><Link href={`/admin/accounting/checks/${check.id}`}>{check.payee}</Link>{check.status === "void" && <small className="pill">{t("Void")}</small>}
            <div><small>{check.bank ? accountLabel(check.bank) : ""}{check.memo ? ` · ${check.memo}` : ""}</small></div></th>
          <td>{formatDay(check.date, undefined, t.locale)}</td>
          <td className="numeric"><strong>{check.status === "void" ? <s>{money(check.amount_cents)}</s> : money(check.amount_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><ReceiptText size={28} /><h3>{filtered ? t("No checks match") : t("No checks yet")}</h3><p>{filtered ? t("Try another search.") : t("Write a check to pay a vendor, rent or anything else from the bank.")}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" data-rows={meta.total} data-pages={meta.last_page} aria-label={t("Check pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </>;
}
