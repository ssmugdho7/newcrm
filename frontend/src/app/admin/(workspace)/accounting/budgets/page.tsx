import Link from "next/link";
import { Target } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { NewBudgetForm } from "@/components/accounting/new-budget-form";
import { DataTable, Panel } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { money, months, type BudgetSummary, type LedgerSettings } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const metadata = { title: "Budgets" };
const notices: Record<string, string> = { deleted: "Budget deleted." };

export default async function Budgets({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const user = await requirePermission("accounting.view");
  const { saved } = await searchParams;
  const [{ data, meta }, settings] = await Promise.all([
    crmApi<{ data: BudgetSummary[]; meta: { current_year: number } }>("/accounting/budgets"),
    crmApi<{ data: LedgerSettings }>("/accounting/settings"),
  ]);
  return <>
    <div className="page-heading"><div><h1>Budgets</h1><p>Plan each month&apos;s income and spending, then see how the year is going against the plan.</p></div></div>
    <AccountingTabs current="/admin/accounting/budgets" />
    {saved && notices[saved] && <p className="notice success" role="status">{notices[saved]}</p>}
    {data.length ? <Panel><DataTable label="Budgets"><thead><tr><th>Budget</th><th>Year</th><th className="numeric">Planned income</th><th className="numeric">Planned spending</th></tr></thead>
      <tbody>{data.map((budget) => <tr key={budget.id}>
        <th scope="row"><Link href={`/admin/accounting/budgets/${budget.id}`}>{budget.name}</Link></th>
        <td>{formatDay(budget.year_start, { month: "short", year: "numeric" })} to {formatDay(budget.year_end, { month: "short", year: "numeric" })}</td>
        <td className="numeric">{money(budget.income_cents ?? 0)}</td><td className="numeric">{money(budget.expense_cents ?? 0)}</td></tr>)}</tbody></DataTable></Panel>
      : <Panel><div className="empty-state"><Target size={28} /><h3>No budgets yet</h3><p>{can(user, "accounting.manage") ? "Create one below. Starting from last year's figures is the quickest way." : "Someone who keeps the books can add one."}</p></div></Panel>}
    {can(user, "accounting.manage") && <Panel className="lead-form"><h2>New budget</h2>
      <NewBudgetForm currentYear={meta.current_year} yearStartMonth={months[settings.data.year_start_month - 1] ?? "January"} /></Panel>}
  </>;
}
