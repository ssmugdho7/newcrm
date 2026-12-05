import { can } from "@/lib/crm";
import Link from "next/link";
import { Plus, Receipt, Search } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { expenseCategories, type Expense, type ExpenseCategory } from "@/lib/finance";
import { formatDay, usd } from "@/lib/sales";

export const metadata = { title: "Expenses" };
type Listing = { data: Expense[]; meta: { current_page: number; last_page: number; total: number; total_cents: number } };
const notices: Record<string, string> = { added: "Expense added.", updated: "Expense updated.", deleted: "Expense moved to Trash." };

export default async function Expenses({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requirePermission("sales.view");
  const raw = await searchParams;
  const category = raw.category && raw.category in expenseCategories ? raw.category as ExpenseCategory : "";
  const isDay = (value?: string) => value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
  const from = isDay(raw.from), to = isDay(raw.to);
  const q = (raw.q ?? "").trim().slice(0, 100);
  const page = raw.page && /^\d{1,6}$/.test(raw.page) ? raw.page : "1";
  const filters = Object.fromEntries(Object.entries({ category, from, to, q }).filter(([, value]) => value));
  const { data, meta } = await crmApi<Listing>(`/expenses?${new URLSearchParams({ ...filters, page })}`);
  const pageHref = (next: number) => `/admin/expenses?${new URLSearchParams({ ...filters, page: String(next) })}`;
  const filtered = Object.keys(filters).length > 0;
  return <>
    <div className="page-heading"><div><h1>Expenses</h1><p>Track what jobs and the business cost, so reports show real profit.</p></div>
      {can(user, "sales.manage") && <Link href="/admin/expenses/new" className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />Add expense</Link>}</div>
    {raw.saved && notices[raw.saved] && <p className="notice success" role="status">{notices[raw.saved]}</p>}
    <Panel>
      <form className="filter-bar expense-filters" action="/admin/expenses">
        <label className="search-field"><Search size={17} aria-hidden="true" /><span className="visually-hidden">Search expenses</span><input name="q" defaultValue={q} placeholder="Search title or vendor…" maxLength={100} /></label>
        <label className="compact-field">Category<select name="category" defaultValue={category}><option value="">All</option>{Object.entries(expenseCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="compact-field">From<input type="date" name="from" defaultValue={from} /></label>
        <label className="compact-field">To<input type="date" name="to" defaultValue={to} /></label>
        <button className="button secondary">Apply</button>
        {filtered && <Link href="/admin/expenses" className="button ghost">Clear</Link>}
      </form>
      <div className="expense-total"><span>{meta.total} {meta.total === 1 ? "expense" : "expenses"}{filtered ? " match" : ""}</span><strong>{usd(meta.total_cents)}</strong></div>
      {data.length ? <DataTable label="Expenses"><thead><tr><th>Expense</th><th>Category</th><th>Job</th><th>Date</th><th className="numeric">Amount</th></tr></thead>
        <tbody>{data.map((expense) => <tr key={expense.id}>
          <th scope="row"><Link href={`/admin/expenses/${expense.id}`}>{expense.title}</Link>{expense.vendor && <div><small>{expense.vendor}</small></div>}</th>
          <td><span className={`pill cat-${expense.category}`}>{expenseCategories[expense.category]}</span></td>
          <td>{expense.project?.name ?? expense.customer?.name ?? <span className="muted">General</span>}{expense.billable && <div><small>Billable</small></div>}</td>
          <td>{formatDay(expense.spent_on)}</td>
          <td className="numeric"><strong>{usd(expense.amount_cents)}</strong></td>
        </tr>)}</tbody></DataTable>
        : <div className="empty-state"><Receipt size={28} /><h3>{filtered ? "No expenses match" : "No expenses yet"}</h3><p>{filtered ? "Try a wider date range or another category." : "Add materials, subcontractors and other costs as they come in."}</p></div>}
      {meta.last_page > 1 && <nav className="table-footer" aria-label="Expense pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page - 1)}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
      </nav>}
    </Panel>
  </>;
}
