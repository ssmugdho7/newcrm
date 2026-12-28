import Link from "@/platform/link";
import { BookOpenCheck, Plus, Search } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { accountLabel, isDay, money, sourceLabels, type EntrySource, type LedgerEntry } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Journal");
type Listing = { data: LedgerEntry[]; meta: { current_page: number; last_page: number; total: number } };
const notices: Record<string, string> = { deleted: "Entry deleted." };

export default async function Journal({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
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
    <div className="page-heading"><div><h1>{t("Journal")}</h1><p>{t("Every entry in the books. Invoices, payments and expenses post here by themselves.")}</p></div>
      {can(user, "accounting.manage") && <div className="heading-actions">
        <Link href="/admin/accounting/journal/new?kind=transfer" className={buttonClass()}><Plus size={16} aria-hidden="true" />{t("Transfer")}</Link>
        <Link href="/admin/accounting/journal/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Journal entry")}</Link></div>}</div>
    <AccountingTabs current="/admin/accounting/journal" />
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{t(notices[raw.saved])}</p>}
    <Panel>
      <form className="filter-bar expense-filters" action="/admin/accounting/journal">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search entries")}</span><input name="q" defaultValue={q} placeholder={t("Search memo or number…")} maxLength={100} /></label>
        <label className="compact-field">{t("Kind")}<select name="source" defaultValue={source}><option value="">{t("All")}</option>{Object.entries(sourceLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <label className="compact-field">{t("From")}<input type="date" name="from" defaultValue={from} /></label>
        <label className="compact-field">{t("To")}<input type="date" name="to" defaultValue={to} /></label>
        {account && <input type="hidden" name="account" value={account} />}
        <button className="button secondary">{t("Apply")}</button>
        {filtered && <Link href="/admin/accounting/journal" className="button ghost">{t("Clear")}</Link>}
      </form>
      <div className="expense-total"><span>{meta.total} {meta.total === 1 ? t("entry") : t("entries")}{filtered ? ` ${t("match")}` : ""}</span></div>
      {data.length ? <DataTable label={t("Journal entries")}><thead><tr><th>{t("Date")}</th><th>{t("Entry")}</th><th>{t("Accounts")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
        <tbody>{data.map((entry) => <tr key={entry.id}>
          <td>{formatDay(entry.date, undefined, t.locale)}</td>
          <th scope="row"><Link href={`/admin/accounting/journal/${entry.id}`}>{t(entry.memo ?? sourceLabels[entry.source_type])}</Link>
            <div><small>{t(sourceLabels[entry.source_type])}{entry.number ? ` · ${entry.number}` : ""}{entry.customer ? ` · ${entry.customer.name}` : ""}</small></div></th>
          <td><ul className="plain-list">{entry.lines.slice(0, 3).map((line) => <li key={line.id}><small>{line.debit_cents ? t("Dr") : t("Cr")} {accountLabel(line.account)}</small></li>)}
            {entry.lines.length > 3 && <li><small>{t("and {count} more", { count: entry.lines.length - 3 })}</small></li>}</ul></td>
          <td className="numeric"><strong>{money(entry.total_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><BookOpenCheck size={28} /><h3>{filtered ? t("No entries match") : t("No entries yet")}</h3><p>{filtered ? t("Try a wider date range or another kind.") : t("Publish an invoice, record a payment or an expense, or add a journal entry.")}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" data-rows={meta.total} data-pages={meta.last_page} aria-label={t("Journal pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </>;
}
