import Link from "@/platform/link";
import { Target } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { NewBudgetForm } from "@/components/accounting/new-budget-form";
import { DataTable, Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { money, months, type BudgetSummary, type LedgerSettings } from "@/lib/accounting";
import { can } from "@/lib/crm";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("Budgets");
const notices: Record<string, string> = { deleted: "Budget deleted." };

export default async function Budgets({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const t = await getT();
  const user = await requirePermission("accounting.view");
  const { saved } = await searchParams;
  const [{ data, meta }, settings] = await Promise.all([
    crmApi<{ data: BudgetSummary[]; meta: { current_year: number } }>("/accounting/budgets"),
    crmApi<{ data: LedgerSettings }>("/accounting/settings"),
  ]);
  return <>
    <div className="page-heading"><div><h1>{t("Budgets")}</h1><p>{t("Plan each month's income and spending, then see how the year is going against the plan.")}</p></div></div>
    <AccountingTabs current="/admin/accounting/budgets" />
    {saved && notices[saved] && <p className="notice success" role="status">{t(notices[saved])}</p>}
    {data.length ? <Panel><DataTable label={t("Budgets")}><thead><tr><th>{t("Budget")}</th><th>{t("Year")}</th><th className="numeric">{t("Planned income")}</th><th className="numeric">{t("Planned spending")}</th></tr></thead>
      <tbody>{data.map((budget) => <tr key={budget.id}>
        <th scope="row"><Link href={`/admin/accounting/budgets/${budget.id}`}>{budget.name}</Link></th>
        <td>{t("{date} to {date2}", { date: formatDay(budget.year_start, { month: "short", year: "numeric" }, t.locale), date2: formatDay(budget.year_end, { month: "short", year: "numeric" }, t.locale) })}</td>
        <td className="numeric">{money(budget.income_cents ?? 0)}</td><td className="numeric">{money(budget.expense_cents ?? 0)}</td></tr>)}</tbody></DataTable></Panel>
      : <Panel><div className="empty-state"><Target size={28} /><h3>{t("No budgets yet")}</h3><p>{can(user, "accounting.manage") ? t("Create one below. Starting from last year's figures is the quickest way.") : t("Someone who keeps the books can add one.")}</p></div></Panel>}
    {can(user, "accounting.manage") && <Panel className="lead-form"><h2>{t("New budget")}</h2>
      <NewBudgetForm currentYear={meta.current_year} yearStartMonth={t(months[settings.data.year_start_month - 1] ?? "January")} /></Panel>}
  </>;
}
