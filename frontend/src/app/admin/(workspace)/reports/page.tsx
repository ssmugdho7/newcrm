import Link from "next/link";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Banknote, FileText, Scale, Wallet } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { CashChart } from "@/components/finance/cash-chart";
import { Panel } from "@/components/ui";
import { crmApi, requirePermission } from "@/lib/api";
import { expenseCategories, type FinanceSummary } from "@/lib/finance";
import { usd } from "@/lib/sales";

export const metadata = { title: "Finance reports" };
const agingLabels: [keyof FinanceSummary["aging"], string][] = [["current", "Not yet due"], ["days_1_30", "1–30 days late"], ["days_31_60", "31–60 days late"], ["days_61_90", "61–90 days late"], ["days_over_90", "Over 90 days late"]];

function Dollars({ cents }: { cents: number }) {
  return <>{cents < 0 && "−"}$<CountUp value={Math.round(Math.abs(cents) / 100)} /></>;
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  await requirePermission("sales.manage");
  const { year: rawYear } = await searchParams;
  const thisYear = Number(new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "America/New_York" }).format(new Date()));
  const year = rawYear && /^\d{4}$/.test(rawYear) && Number(rawYear) >= 2000 && Number(rawYear) <= thisYear ? Number(rawYear) : thisYear;
  const { data } = await crmApi<{ data: FinanceSummary }>(`/finance/summary?year=${year}`);
  const t = data.totals;
  const cards = [
    { label: "Invoiced", value: t.invoiced_cents, icon: FileText, tone: "blue", note: `Invoices issued in ${year}` },
    { label: "Collected", value: t.collected_cents, icon: ArrowDownLeft, tone: "green", note: `Payments received in ${year}` },
    { label: "Expenses", value: t.expenses_cents, icon: ArrowUpRight, tone: "gold", note: `Costs recorded in ${year}` },
    { label: "Net cash", value: t.net_cents, icon: Scale, tone: t.net_cents >= 0 ? "green" : "red", note: "Collected minus expenses" },
  ];
  const agingMax = Math.max(1, ...Object.values(data.aging));
  const categoryMax = Math.max(1, ...data.expense_categories.map((c) => c.amount_cents));
  return <>
    <div className="page-heading"><div><h1>Finance reports</h1><p>Money in, money out, and who still owes what.</p></div>
      <nav className="segmented" aria-label="Report year">{[thisYear - 2, thisYear - 1, thisYear].map((option) =>
        <Link key={option} href={`/admin/reports?year=${option}`} aria-current={option === year ? "page" : undefined}>{option}</Link>)}</nav></div>
    <section className="metrics finance-metrics" aria-label={`${year} totals`}>
      {cards.map(({ label, value, icon: Icon, tone, note }) => <article className="panel metric" key={label}>
        <span className={`metric-icon ${tone}`}><Icon size={19} aria-hidden="true" /></span><p>{label}</p><strong><Dollars cents={value} /></strong><small>{note}</small>
      </article>)}
    </section>
    <div className="report-grid">
      <Panel className="report-card wide">
        <header className="panel-heading"><div><h2>Cash flow</h2><p>Collected vs. expenses each month of {year}. Hover a month for exact amounts.</p></div></header>
        <CashChart months={data.months} year={year} />
      </Panel>
      <Panel className="report-card">
        <header className="panel-heading"><div><h2>Outstanding</h2><p>Unpaid invoice balances today, by how late they are.</p></div></header>
        <div className="report-headline"><Wallet size={18} aria-hidden="true" /><strong>{usd(t.outstanding_cents)}</strong><span>owed</span>
          {t.overdue_count > 0 && <Link href="/admin/sales?view=overdue" className="pill pill-lost"><AlertTriangle size={12} aria-hidden="true" />{t.overdue_count} overdue · {usd(t.overdue_cents)}</Link>}</div>
        <ul className="hbars">{agingLabels.map(([key, label]) => <li key={key}>
          <span className="hbar-label">{label}</span>
          <span className="hbar-track"><span className={`hbar-fill${key === "current" ? "" : " late"}`} style={{ width: `${(data.aging[key] / agingMax) * 100}%` }} /></span>
          <span className="hbar-value">{usd(data.aging[key])}</span></li>)}</ul>
      </Panel>
      <Panel className="report-card">
        <header className="panel-heading"><div><h2>Where the money went</h2><p>Expenses by category in {year}.</p></div><Link href={`/admin/expenses?from=${year}-01-01&to=${year}-12-31`} className="button ghost compact">View all</Link></header>
        {data.expense_categories.length ? <ul className="hbars">{data.expense_categories.map((c) => <li key={c.category}>
          <Link className="hbar-label" href={`/admin/expenses?category=${c.category}&from=${year}-01-01&to=${year}-12-31`}>{expenseCategories[c.category] ?? c.category}</Link>
          <span className="hbar-track"><span className="hbar-fill spend" style={{ width: `${(c.amount_cents / categoryMax) * 100}%` }} /></span>
          <span className="hbar-value">{usd(c.amount_cents)}</span></li>)}</ul>
          : <p className="empty-inline">No expenses recorded in {year}. <Link href="/admin/expenses/new">Add one</Link></p>}
      </Panel>
      <Panel className="report-card">
        <header className="panel-heading"><div><h2>Largest balances</h2><p>Customers with the most unpaid.</p></div><Link href="/admin/sales?view=due" className="button ghost compact">All unpaid</Link></header>
        {data.top_balances.length ? <ol className="balance-list">{data.top_balances.map((row) => <li key={row.id}>
          <span className={`avatar tone-${row.id % 5}`} aria-hidden="true"><Banknote size={15} /></span>
          <Link href={`/admin/customers/${row.id}`}>{row.name ?? "Customer"}</Link><small>{row.invoices} {row.invoices === 1 ? "invoice" : "invoices"}</small>
          <strong>{usd(row.balance_cents)}</strong></li>)}</ol>
          : <p className="empty-inline">Every invoice is paid. Nice work.</p>}
      </Panel>
    </div>
  </>;
}
