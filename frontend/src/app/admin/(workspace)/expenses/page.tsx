import { can } from "@/lib/crm";
import Link from "next/link";
import { Plus, Receipt, Search } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { expenseCategories, type Expense, type ExpenseCategory, type PaidWith } from "@/lib/finance";
import { formatDay, usd } from "@/lib/sales";

export const generateMetadata = translatedTitle("Expenses");
type Listing = { data: Expense[]; meta: { current_page: number; last_page: number; total: number; total_cents: number } };
const notices: Record<string, string> = { added: "Expense added.", updated: "Expense updated.", deleted: "Expense moved to Trash." };

export default async function Expenses({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  const user = await requirePermission("sales.view");
  const raw = await searchParams;
  const category = raw.category && raw.category in expenseCategories ? raw.category as ExpenseCategory : "";
  const isDay = (value?: string) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  const from = isDay(raw.from), to = isDay(raw.to);
  const q = (raw.q ?? "").trim().slice(0, 100);
  const paid_with = raw.paid_with && /^\d{1,15}$/.test(raw.paid_with) ? raw.paid_with : "";
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ category, from, to, q, paid_with }).filter(([, value]) => value));
  const [{ data, meta }, accounts] = await Promise.all([
    crmApi<Listing>(`/expenses?${new URLSearchParams({ ...filters, page })}`),
    crmApi<{ data: { accounts: PaidWith[] } }>("/finance/options").then((result) => result.data.accounts).catch(() => []),
  ]);
  const pageHref = (next: number) => `/admin/expenses?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Object.keys(filters).length > 0;
  return <>
    <div className="page-heading"><div><h1>{t("Expenses")}</h1><p>{t("Track what jobs and the business cost, so reports show real profit.")}</p></div>
      {can(user, "sales.manage") && <Link href="/admin/expenses/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("Add expense")}</Link>}</div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{t(notices[raw.saved])}</p>}
    <Panel>
      <form className="filter-bar expense-filters" action="/admin/expenses">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">{t("Search expenses")}</span><input name="q" defaultValue={q} placeholder={t("Search title or vendor…")} maxLength={100} /></label>
        <label className="compact-field">{t("Category")}<select name="category" defaultValue={category}><option value="">{t("All")}</option>{Object.entries(expenseCategories).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        {accounts.length > 0 && <label className="compact-field">{t("Paid with")}<select name="paid_with" defaultValue={paid_with}><option value="">{t("All")}</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>}
        <label className="compact-field">{t("From")}<input type="date" name="from" defaultValue={from} /></label>
        <label className="compact-field">{t("To")}<input type="date" name="to" defaultValue={to} /></label>
        <button className="button secondary">{t("Apply")}</button>
        {filtered && <Link href="/admin/expenses" className="button ghost">{t("Clear")}</Link>}
      </form>
      <div className="expense-total"><span>{meta.total} {meta.total === 1 ? t("expense") : t("expenses")}{filtered ? ` ${t("match")}` : ""}</span><strong>{usd(meta.total_cents)}</strong></div>
      {data.length ? <DataTable label={t("Expenses")}><thead><tr><th>{t("Expense")}</th><th>{t("Category")}</th><th>{t("Job")}</th><th>{t("Date")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
        <tbody>{data.map((expense) => <tr key={expense.id}>
          <th scope="row"><Link href={`/admin/expenses/${expense.id}`}>{expense.title}</Link>{(expense.vendor || expense.paid_from) && <div><small>{[expense.vendor, expense.paid_from?.name].filter(Boolean).join(" · ")}</small></div>}</th>
          <td><span className={`pill cat-${expense.category}`}>{t(expenseCategories[expense.category])}</span></td>
          <td>{expense.project?.name ?? expense.customer?.name ?? <span className="muted">{t("General")}</span>}{expense.billable && <div><small>{t("Billable")}</small></div>}</td>
          <td>{formatDay(expense.spent_on, undefined, t.locale)}</td>
          <td className="numeric"><strong>{usd(expense.amount_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><Receipt size={28} /><h3>{filtered ? t("No expenses match") : t("No expenses yet")}</h3><p>{filtered ? t("Try a wider date range or another category.") : t("Add materials, subcontractors and other costs as they come in.")}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label={t("Expense pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>{t("Previous")}</Link>}
        <span>{t("Page {current_page} of {last_page}", { current_page: meta.current_page, last_page: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
      </nav>}
    </Panel>
  </>;
}
