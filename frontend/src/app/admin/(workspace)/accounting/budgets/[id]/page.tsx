import Link from "next/link";
import { notFound } from "next/navigation";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { BudgetEditor } from "@/components/accounting/budget-editor";
import { DeleteDialog } from "@/components/delete-dialog";
import { PrintButton } from "@/components/print-button";
import { Panel, buttonClass } from "@/components/ui";
import { deleteBudget } from "@/lib/accounting-extras-actions";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import { accountLabel, basisLabels, money, monthShort, type Basis, type Budget, type BudgetRow } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Budget" };

/** Over budget is bad for spending and good for income. */
function Variance({ row, group }: { row: { budget: number; actual: number }; group: "income" | "expense" }) {
  const difference = row.actual - row.budget;
  if (!row.budget && !row.actual) return <span className="muted">—</span>;
  const good = group === "income" ? difference >= 0 : difference <= 0;
  return <span className={good ? "variance good" : "variance bad"}>{difference > 0 ? "+" : ""}{money(difference)}</span>;
}

export default async function BudgetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; saved?: string; basis?: string; view?: string }> }) {
  const user = await requirePermission("accounting.view");
  const { id } = await params;
  const raw = await searchParams;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const basis = raw.basis === "cash" || raw.basis === "accrual" ? raw.basis as Basis : "";
  let budget: Budget;
  try {
    budget = (await crmApi<{ data: Budget }>(`/accounting/budgets/${id}${basis ? `?basis=${basis}` : ""}`)).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const manage = can(user, "accounting.manage");
  const period = `${formatDay(budget.year_start, { month: "short", year: "numeric" })} to ${formatDay(budget.year_end, { month: "short", year: "numeric" })}`;
  if (manage && raw.edit === "1") return <>
    <div className="page-heading"><div><h1>Edit {budget.name}</h1><p>{period}</p></div></div>
    <BudgetEditor budget={budget} />
  </>;
  const monthly = raw.view === "months";
  const planned = budget.rows.filter((row) => row.budget_cents || row.actual_cents);
  const sum = (rows: BudgetRow[], key: "budget_cents" | "actual_cents") => rows.reduce((total, row) => total + row[key], 0);
  const net = (key: "budget_cents" | "actual_cents") => sum(planned.filter((row) => row.group === "income"), key) - sum(planned.filter((row) => row.group === "expense"), key);
  const section = (group: "income" | "expense", title: string) => {
    const rows = planned.filter((row) => row.group === group);
    if (!rows.length) return null;
    return <section aria-labelledby={`budget-${group}`}><h2 id={`budget-${group}`}>{title}</h2>
      <Panel><div className="table-scroll"><table className={monthly ? "budget-months" : undefined} aria-label={`${title}: budget against actual`}>
        {monthly ? <>
          <thead><tr><th scope="col">Account</th>{budget.months.map((month) => <th key={month} scope="col" className="numeric">{monthShort(month)}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><th scope="row">{accountLabel(row)}</th>
            {budget.months.map((month, index) => <td key={month} className="numeric"><div>{money(row.actuals[index])}</div><small className="muted">of {money(row.amounts[index])}</small></td>)}</tr>)}</tbody>
        </> : <>
          <thead><tr><th scope="col">Account</th><th scope="col" className="numeric">Budget</th><th scope="col" className="numeric">Actual</th><th scope="col" className="numeric">Difference</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><th scope="row">{accountLabel(row)}</th>
            <td className="numeric">{money(row.budget_cents)}</td><td className="numeric">{money(row.actual_cents)}</td>
            <td className="numeric"><Variance row={{ budget: row.budget_cents, actual: row.actual_cents }} group={group} /></td></tr>)}</tbody>
          <tfoot><tr><th scope="row">Total {title.toLowerCase()}</th><td className="numeric"><strong>{money(sum(rows, "budget_cents"))}</strong></td><td className="numeric"><strong>{money(sum(rows, "actual_cents"))}</strong></td>
            <td className="numeric"><Variance row={{ budget: sum(rows, "budget_cents"), actual: sum(rows, "actual_cents") }} group={group} /></td></tr></tfoot>
        </>}
      </table></div></Panel></section>;
  };
  const viewHref = (view: string) => `/admin/accounting/budgets/${budget.id}?${new URLSearchParams(Object.fromEntries(Object.entries({ view, basis }).filter(([, value]) => value)))}`;
  return <>
    <div className="page-heading"><div><h1>{budget.name}</h1><p>{period} · actual figures on the {basisLabels[budget.basis].toLowerCase()} basis</p></div>
      <div className="heading-actions"><PrintButton />
        {manage && <Link href={`/admin/accounting/budgets/${budget.id}?edit=1`} className={buttonClass({ variant: "primary" })}>Edit amounts</Link>}</div></div>
    <AccountingTabs current="/admin/accounting/budgets" />
    {raw.saved && <p className="notice success" role="status">Budget saved.</p>}
    <nav className="segmented no-print" aria-label="Budget view">
      <Link href={viewHref("")} className={monthly ? undefined : "active"} aria-current={monthly ? undefined : "page"}>Year to date</Link>
      <Link href={viewHref("months")} className={monthly ? "active" : undefined} aria-current={monthly ? "page" : undefined}>Month by month</Link>
    </nav>
    {planned.length ? <>
      {section("income", "Income")}
      {section("expense", "Expenses")}
      <Panel><dl className="reconcile-totals">
        <div><dt>Planned profit</dt><dd>{money(net("budget_cents"))}</dd></div>
        <div><dt>Actual profit so far</dt><dd>{money(net("actual_cents"))}</dd></div>
      </dl><p className="muted">Actual figures count up to today; months that haven&apos;t started are zero.</p></Panel>
    </> : <Panel><div className="empty-state"><h3>Nothing planned yet</h3><p>{manage ? "Use Edit amounts to plan each account's months." : "Someone who keeps the books can fill it in."}</p></div></Panel>}
    {manage && <div className="form-actions no-print"><DeleteDialog label="Delete budget" title={`Delete ${budget.name}?`} description="The plan goes away. The books themselves don't change. This can't be undone." action={deleteBudget.bind(null, budget.id)} quiet /></div>}
  </>;
}
