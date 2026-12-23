import Link from "next/link";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Banknote, FileText, Scale, Wallet } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { CashChart } from "@/components/finance/cash-chart";
import { Panel } from "@/components/ui";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import { expenseCategories, type FinanceSummary } from "@/lib/finance";
import { usd } from "@/lib/sales";

export const generateMetadata = translatedTitle("Finance reports");
const agingLabels: [keyof FinanceSummary["aging"], string][] = [["current", "Not yet due"], ["days_1_30", "1–30 days late"], ["days_31_60", "31–60 days late"], ["days_61_90", "61–90 days late"], ["days_over_90", "Over 90 days late"]];

function Dollars({ cents }: { cents: number }) {
  return <>{cents < 0 && "−"}$<CountUp value={Math.round(Math.abs(cents) / 100)} /></>;
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const t = await getT();
  await requirePermission("sales.view");
  const { year: rawYear } = await searchParams;
  const thisYear = Number(new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "America/New_York" }).format(new Date()));
  const year = rawYear && /^\d{4}$/.test(rawYear) && Number(rawYear) >= 2000 && Number(rawYear) <= thisYear ? Number(rawYear) : thisYear;
  const { data } = await crmApi<{ data: FinanceSummary }>(`/finance/summary?year=${year}`);
  const totals = data.totals;
  const cards = [
    { label: t("Invoiced"), value: totals.invoiced_cents, icon: FileText, tone: "blue", note: t("Invoices issued in {year}", { year }) },
    { label: t("Collected"), value: totals.collected_cents, icon: ArrowDownLeft, tone: "green", note: t("Payments received in {year}", { year }) },
    { label: t("Expenses"), value: totals.expenses_cents, icon: ArrowUpRight, tone: "gold", note: t("Costs recorded in {year}", { year }) },
    { label: t("Net cash"), value: totals.net_cents, icon: Scale, tone: totals.net_cents >= 0 ? "green" : "red", note: t("Collected minus expenses") },
  ];
  const agingMax = Math.max(1, ...Object.values(data.aging));
  const categoryMax = Math.max(1, ...data.expense_categories.map((c) => c.amount_cents));
  return <>
    <div className="page-heading"><div><h1>{t("Finance reports")}</h1><p>{t("Money in, money out, and who still owes what.")}</p></div>
      <nav className="segmented" aria-label={t("Report year")}>{[thisYear - 2, thisYear - 1, thisYear].map((option) =>
        <Link key={option} href={`/admin/reports?year=${option}`} aria-current={option === year ? "page" : undefined}>{option}</Link>)}</nav></div>
    <section className="metrics finance-metrics" aria-label={t("{year} totals", { year })}>
      {cards.map(({ label, value, icon: Icon, tone, note }) => <article className="panel metric" key={label}>
        <span className={`metric-icon ${tone}`}><Icon size={19} aria-hidden="true" /></span><p>{label}</p><strong><Dollars cents={value} /></strong><small>{note}</small>
      </article>)}
    </section>
    <div className="report-grid">
      <Panel className="report-card wide">
        <header className="panel-heading"><div><h2>{t("Cash flow")}</h2><p>{t("Collected vs. expenses each month of {year}. Hover a month for exact amounts.", { year })}</p></div></header>
        <CashChart months={data.months} year={year} />
      </Panel>
      <Panel className="report-card">
        <header className="panel-heading"><div><h2>{t("Outstanding")}</h2><p>{t("Unpaid invoice balances today, by how late they are.")}</p></div></header>
        <div className="report-headline"><Wallet size={18} aria-hidden="true" /><strong>{usd(totals.outstanding_cents)}</strong><span>{t("owed")}</span>
          {totals.overdue_count > 0 && <Link href="/admin/invoices?state=overdue" className="pill pill-lost"><AlertTriangle size={12} aria-hidden="true" />{totals.overdue_count} {t("overdue")} · {usd(totals.overdue_cents)}</Link>}</div>
        <ul className="hbars">{agingLabels.map(([key, label]) => <li key={key}>
          <span className="hbar-label">{t(label)}</span>
          <span className="hbar-track"><span className={`hbar-fill${key === "current" ? "" : " late"}`} style={{ width: `${(data.aging[key] / agingMax) * 100}%` }} /></span>
          <span className="hbar-value">{usd(data.aging[key])}</span></li>)}</ul>
      </Panel>
      <Panel className="report-card">
        <header className="panel-heading"><div><h2>{t("Where the money went")}</h2><p>{t("Expenses by category in {year}.", { year })}</p></div><Link href={`/admin/expenses?from=${year}-01-01&to=${year}-12-31`} className="button ghost compact">{t("View all")}</Link></header>
        {data.expense_categories.length ? <ul className="hbars">{data.expense_categories.map((c) => <li key={c.category}>
          <Link className="hbar-label" href={`/admin/expenses?category=${c.category}&from=${year}-01-01&to=${year}-12-31`}>{t(expenseCategories[c.category] ?? c.category)}</Link>
          <span className="hbar-track"><span className="hbar-fill spend" style={{ width: `${(c.amount_cents / categoryMax) * 100}%` }} /></span>
          <span className="hbar-value">{usd(c.amount_cents)}</span></li>)}</ul>
          : <p className="empty-inline">{t("No expenses recorded in {year}.", { year })} <Link href="/admin/expenses/new">{t("Add one")}</Link></p>}
      </Panel>
      <Panel className="report-card">
        <header className="panel-heading"><div><h2>{t("Largest balances")}</h2><p>{t("Customers with the most unpaid.")}</p></div><Link href="/admin/invoices?state=unpaid_any" className="button ghost compact">{t("All unpaid")}</Link></header>
        {data.top_balances.length ? <ol className="balance-list">{data.top_balances.map((row) => <li key={row.id}>
          <span className={`avatar tone-${row.id % 5}`} aria-hidden="true"><Banknote size={15} /></span>
          <Link href={`/admin/customers/${row.id}`}>{row.name ?? t("Customer")}</Link><small>{row.invoices} {row.invoices === 1 ? t("invoice") : t("invoices")}</small>
          <strong>{usd(row.balance_cents)}</strong></li>)}</ol>
          : <p className="empty-inline">{t("Every invoice is paid. Nice work.")}</p>}
      </Panel>
    </div>
  </>;
}
