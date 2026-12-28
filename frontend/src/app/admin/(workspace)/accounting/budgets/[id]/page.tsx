import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { BudgetEditor } from "@/components/accounting/budget-editor";
import { DeleteDialog } from "@/components/delete-dialog";
import { PrintButton } from "@/components/print-button";
import { Panel, buttonClass } from "@/components/ui";
import { deleteBudget } from "@/lib/accounting-extras-actions";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { accountLabel, basisLabels, money, monthShort, type Basis, type Budget, type BudgetRow } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Budget");

/** Over budget is bad for spending and good for income. */
function Variance({ row, group }: { row: { budget: number; actual: number }; group: "income" | "expense" }) {
  const difference = row.actual - row.budget;
  if (!row.budget && !row.actual) return <span className="muted">—</span>;
  const good = group === "income" ? difference >= 0 : difference <= 0;
  return <span className={good ? "variance good" : "variance bad"}>{difference > 0 ? "+" : ""}{money(difference)}</span>;
}

export default async function BudgetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; saved?: string; basis?: string; view?: string }> }) {
  const t = await getT();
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
  const period = t("{date} to {date2}", { date: formatDay(budget.year_start, { month: "short", year: "numeric" }, t.locale), date2: formatDay(budget.year_end, { month: "short", year: "numeric" }, t.locale) });
  if (manage && raw.edit === "1") return <>
    <div className="page-heading"><div><h1>{t("Edit {name}", { name: budget.name })}</h1><p>{period}</p></div></div>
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
      <Panel><div className="table-scroll"><table className={monthly ? "budget-months" : undefined} aria-label={t("{title}: budget against actual", { title })}>
        {monthly ? <>
          <thead><tr><th scope="col">{t("Account")}</th>{budget.months.map((month) => <th key={month} scope="col" className="numeric">{monthShort(month, t.locale)}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><th scope="row">{accountLabel(row)}</th>
            {budget.months.map((month, index) => <td key={month} className="numeric"><div>{money(row.actuals[index])}</div><small className="muted">{t("of {amount}", { amount: money(row.amounts[index]) })}</small></td>)}</tr>)}</tbody>
        </> : <>
          <thead><tr><th scope="col">{t("Account")}</th><th scope="col" className="numeric">{t("Budget")}</th><th scope="col" className="numeric">{t("Actual")}</th><th scope="col" className="numeric">{t("Difference")}</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}><th scope="row">{accountLabel(row)}</th>
            <td className="numeric">{money(row.budget_cents)}</td><td className="numeric">{money(row.actual_cents)}</td>
            <td className="numeric"><Variance row={{ budget: row.budget_cents, actual: row.actual_cents }} group={group} /></td></tr>)}</tbody>
          <tfoot><tr><th scope="row">{t("Total {title}", { title: title.toLowerCase() })}</th><td className="numeric"><strong>{money(sum(rows, "budget_cents"))}</strong></td><td className="numeric"><strong>{money(sum(rows, "actual_cents"))}</strong></td>
            <td className="numeric"><Variance row={{ budget: sum(rows, "budget_cents"), actual: sum(rows, "actual_cents") }} group={group} /></td></tr></tfoot>
        </>}
      </table></div></Panel></section>;
  };
  const viewHref = (view: string) => `/admin/accounting/budgets/${budget.id}?${new URLSearchParams(Object.fromEntries(Object.entries({ view, basis }).filter(([, value]) => value)))}`;
  return <>
    <div className="page-heading"><div><h1>{budget.name}</h1><p>{period} · {t("actual figures on the {basisLabels} basis", { basisLabels: t(basisLabels[budget.basis]).toLowerCase() })}</p></div>
      <div className="heading-actions"><PrintButton />
        {manage && <Link href={`/admin/accounting/budgets/${budget.id}?edit=1`} className={buttonClass({ variant: "primary" })}>{t("Edit amounts")}</Link>}</div></div>
    <AccountingTabs current="/admin/accounting/budgets" />
    {raw.saved && <p className="notice success" role="status">{t("Budget saved.")}</p>}
    <nav className="segmented no-print" aria-label={t("Budget view")}>
      <Link href={viewHref("")} className={monthly ? undefined : "active"} aria-current={monthly ? undefined : "page"}>{t("Year to date")}</Link>
      <Link href={viewHref("months")} className={monthly ? "active" : undefined} aria-current={monthly ? "page" : undefined}>{t("Month by month")}</Link>
    </nav>
    {planned.length ? <>
      {section("income", "Income")}
      {section("expense", "Expenses")}
      <Panel><dl className="reconcile-totals">
        <div><dt>{t("Planned profit")}</dt><dd>{money(net("budget_cents"))}</dd></div>
        <div><dt>{t("Actual profit so far")}</dt><dd>{money(net("actual_cents"))}</dd></div>
      </dl><p className="muted">{t("Actual figures count up to today; months that haven't started are zero.")}</p></Panel>
    </> : <Panel><div className="empty-state"><h3>{t("Nothing planned yet")}</h3><p>{manage ? t("Use Edit amounts to plan each account's months.") : t("Someone who keeps the books can fill it in.")}</p></div></Panel>}
    {manage && <div className="form-actions no-print"><DeleteDialog label={t("Delete budget")} title={t("Delete {name}?", { name: budget.name })} description={t("The plan goes away. The books themselves don't change. This can't be undone.")} action={deleteBudget.bind(null, budget.id)} quiet /></div>}
  </>;
}
