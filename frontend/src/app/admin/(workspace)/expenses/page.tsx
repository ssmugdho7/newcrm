import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { Plus, Receipt, Search, Tags, Upload } from "lucide-react";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { FilterPanel } from "@/components/filter-panel";
import { ExpensesTable } from "@/components/finance/expenses-table";
import { Button, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { can } from "@/lib/crm";
import { expenseFiltersOn, expenseParams, expenseQuery, expenseSorts, expenseStates, readExpenseFilters, type ExpenseFilters, type ExpenseState, type ExpenseSummary } from "@/lib/expense-list";
import { expenseMethods, type Expense, type ExpenseCategory, type PaidWith } from "@/lib/finance";
import { prefsCookie, readPage, readPer, readPrefs, type ListMeta } from "@/lib/list-view";
import { todayInNewYork, usd } from "@/lib/sales";

export const generateMetadata = translatedTitle("Expenses");
const base = "/admin/expenses";
const totals: [ExpenseState, string][] = [["billable", "green"], ["non_billable", "gold"], ["unbilled", "red"], ["billed", "blue"]];

/** Expenses, laid out like the legacy page: the year's totals, then the full table. */
export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const [viewer, params] = await Promise.all([requirePermission("sales.view"), searchParams]);
  const prefs = readPrefs((await cookies()).get(prefsCookie("expense"))?.value, expenseSorts);
  const asked = readExpenseFilters(params);
  // Newest first until this person sorts otherwise.
  const filters: ExpenseFilters = asked.sort ? asked : { ...asked, sort: prefs.sort ?? "date", dir: prefs.sort ? prefs.dir : "desc" };
  const per = readPer(params, prefs), list = expenseQuery(filters);
  Object.entries({ page: String(readPage(params)), per_page: String(per) }).forEach(([name, value]) => list.set(name, value));
  const year = asked.year || todayInNewYork().slice(0, 4);
  const [summary, records, options] = await Promise.all([
    crmApi<{ data: ExpenseSummary }>(`/expenses/summary?year=${year}`).then((result) => result.data),
    crmApi<{ data: Expense[]; meta: ListMeta & { total_cents: number } }>(`/expenses?${list}`),
    crmApi<{ data: { accounts: PaidWith[]; categories: ExpenseCategory[] } }>("/finance/options").then((result) => result.data),
  ]);
  const at = (next: Partial<ExpenseFilters>) => { const query = expenseParams(next); return query.size ? `${base}?${query}` : base; };
  const active = expenseFiltersOn(asked), filtered = active > 0 || Object.values(asked).some(Boolean);
  const editable = can(viewer, "sales.manage"), years = [...new Set([...summary.years, Number(year)])].sort((a, b) => b - a);
  const shortcuts = (["repeating", "no_receipt"] as const).filter((state) => summary.states[state].count > 0 || asked.state === state);
  const saved = params.saved === "deleted";
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Expenses")}</h1></div>
      <form action={base} className="year-picker no-print"><label className="compact-field">{t("Totals for")}<AutoSubmitSelect name="year" defaultValue={year} key={year}>{years.map((value) => <option key={value}>{value}</option>)}</AutoSubmitSelect></label><noscript><Button size="compact">{t("Apply")}</Button></noscript></form></div>
    {saved && <p className="notice success" role="status">{t("Expense moved to Trash.")}</p>}
    <nav className="contract-counters expense-counters" aria-label={t("Totals of {year}", { year })}>
      <Link href={at({ year })} aria-current={asked.year && !asked.state ? "page" : undefined}><strong>{usd(summary.total.cents)}</strong><span className="ink-gray">{t("Total")}</span></Link>
      {totals.map(([state, tone]) => <Link key={state} href={at({ year, state })} aria-current={asked.state === state ? "page" : undefined}><strong>{usd(summary.states[state].cents)}</strong><span className={`ink-${tone}`}>{t(expenseStates[state])}</span></Link>)}
    </nav>
    <div className="contract-tools no-print">
      <span className="heading-actions">
        {editable && <><Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New expense")}</Link>
          <Link href={`${base}/import`} className={buttonClass()}><Upload size={16} aria-hidden="true" />{t("Import")}</Link></>}
        {viewer.role === "admin" && <Link href="/admin/expense-categories" className={buttonClass()}><Tags size={16} aria-hidden="true" />{t("Categories")}</Link>}
      </span>
      <FilterPanel list="expense" base={base} count={active}>
        <form action={base} className="contract-filters">
          {(["q", "year", "state", "sort", "dir", "customer", "project", "parent"] as const).map((name) => asked[name] && <input key={name} type="hidden" name={name} value={asked[name]} />)}
          <div className="form-grid">
            <label className="field">{t("Category")}<select name="category" defaultValue={asked.category}><option value="">{t("Any")}</option>{options.categories.map(({ key, name }) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
            <label className="field">{t("Payment method")}<select name="method" defaultValue={asked.method}><option value="">{t("Any")}</option>{Object.entries(expenseMethods).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
            {options.accounts.length > 0 && <label className="field">{t("Paid with")}<select name="paid_with" defaultValue={asked.paid_with}><option value="">{t("Any")}</option>{options.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>}
            <span className="field-pair"><label className="field">{t("Date from")}<input type="date" name="from" defaultValue={asked.from} /></label><label className="field">{t("to")}<input type="date" name="to" defaultValue={asked.to} /></label></span>
            <span className="field-pair"><label className="field">{t("Amount from ($)")}<input name="amount_from" inputMode="decimal" maxLength={12} defaultValue={asked.amount_from} /></label><label className="field">{t("to")}<input name="amount_to" inputMode="decimal" maxLength={12} defaultValue={asked.amount_to} /></label></span>
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={at({ q: asked.q, year: asked.year, state: asked.state })} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <nav className="status-chips no-print" aria-label={t("Show")}>
      <Link href={base} aria-current={!filtered ? "page" : undefined}>{t("Every expense")}</Link>
      {shortcuts.map((state) => <Link key={state} href={at({ year, state })} aria-current={asked.state === state ? "page" : undefined}><strong>{summary.states[state].count}</strong>{t(expenseStates[state])}</Link>)}
    </nav>
    <Panel className="contract-list">
      <ExpensesTable rows={records.data} categories={options.categories} accounts={options.accounts} meta={records.meta} per={per} filters={filters} prefs={prefs} editable={editable}
        search={<form action={base} className="search-inline" role="search">
          {[...expenseParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search expenses")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search name, vendor, job or reference…")} /></label>
        </form>}
        empty={<div className="empty-state"><Receipt size={28} aria-hidden="true" /><h3>{filtered ? t("No expenses match") : t("No expenses yet")}</h3>
          <p>{filtered ? <Link href={base}>{t("Show all of them")}</Link> : t("Add materials, subcontractors and other costs as they come in.")}</p></div>} />
      {filtered && records.meta.total > 0 && <p className="expense-total"><span>{records.meta.total === 1 ? t("1 expense in this list") : t("{count} expenses in this list", { count: records.meta.total })}</span><strong>{usd(records.meta.total_cents)}</strong></p>}
    </Panel>
  </div>;
}
