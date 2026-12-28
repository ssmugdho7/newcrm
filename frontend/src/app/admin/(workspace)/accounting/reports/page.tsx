import Link from "@/platform/link";
import { Download } from "lucide-react";
import { AccountingTabs } from "@/components/accounting/accounting-tabs";
import { ReportTables } from "@/components/accounting/report-tables";
import { PrintButton } from "@/components/print-button";
import { buttonClass, DataTable, Panel } from "@/components/ui";
import { ApiError, crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import {
  accountLabel, basisLabels, basisReports, dayReports, exportFiles, isDay, isTableReport, money, reportNames, sourceLabels, tableReportNames,
  type AccountingReport, type BalanceSheet, type Basis, type ChartOfAccounts, type ExportFile, type GeneralLedger, type ProfitAndLoss, type ReportName, type ReportSection, type TrialBalance,
} from "@/lib/accounting";
import { formatDay } from "@/lib/sales";
import { useT } from "#use-t";

export const generateMetadata = translatedTitle("Accounting reports");

function Section({ section, href }: { section: ReportSection; href: (id: number) => string }) {
  const t = useT();
  return <tbody>
    <tr className="report-heading"><th scope="rowgroup" colSpan={2}>{t(section.label)}</th></tr>
    {section.rows.length ? section.rows.map((row) => <tr key={`${row.id ?? row.name}`}>
      <th scope="row" className="indent">{row.id ? <Link href={href(row.id)}>{accountLabel(row)}</Link> : t(row.name)}</th>
      <td className="numeric">{money(row.amount_cents)}</td></tr>)
      : <tr><td className="indent muted" colSpan={2}>{t("Nothing in this period")}</td></tr>}
    <tr className="report-subtotal"><th scope="row">{t("Total {label}", { label: t(section.label).charAt(0).toLowerCase() + t(section.label).slice(1) })}</th><td className="numeric">{money(section.total_cents)}</td></tr>
  </tbody>;
}

function Total({ label, cents, strong }: { label: string; cents: number; strong?: boolean }) {
  return <tbody><tr className={strong ? "report-total" : "report-subtotal"}><th scope="row">{label}</th><td className="numeric">{money(cents)}</td></tr></tbody>;
}

function ProfitAndLossView({ report, href }: { report: ProfitAndLoss; href: (id: number) => string }) {
  const t = useT();
  const [income, cost, expenses, otherIncome, otherExpense] = report.sections;
  return <DataTable label={t("Profit and loss")} className="report-table"><thead><tr><th>{t("Account")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
    <Section section={income} href={href} /><Section section={cost} href={href} />
    <Total label={t("Gross profit")} cents={report.gross_profit_cents} />
    <Section section={expenses} href={href} />
    <Total label={t("Net operating income")} cents={report.operating_income_cents} />
    {otherIncome.rows.length > 0 && <Section section={otherIncome} href={href} />}
    {otherExpense.rows.length > 0 && <Section section={otherExpense} href={href} />}
    <Total label={t("Net income")} cents={report.net_income_cents} strong />
  </DataTable>;
}

function BalanceSheetView({ report, href }: { report: BalanceSheet; href: (id: number) => string }) {
  const t = useT();
  const balanced = report.total_assets_cents === report.total_liabilities_cents + report.total_equity_cents;
  return <>
    <DataTable label={t("Balance sheet")} className="report-table"><thead><tr><th>{t("Account")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
      {report.assets.map((section) => <Section key={section.key} section={section} href={href} />)}
      <Total label={t("Total assets")} cents={report.total_assets_cents} strong />
      {report.liabilities.map((section) => <Section key={section.key} section={section} href={href} />)}
      <Total label={t("Total liabilities")} cents={report.total_liabilities_cents} />
      {report.equity.map((section) => <Section key={section.key} section={section} href={href} />)}
      <Total label={t("Total equity")} cents={report.total_equity_cents} />
      <Total label={t("Total liabilities and equity")} cents={report.total_liabilities_cents + report.total_equity_cents} strong />
    </DataTable>
    {!balanced && <p className="notice error" role="alert">{t("Assets and liabilities plus equity differ. Check the journal for entries on accounts with the wrong type.")}</p>}
    <p className="muted report-note">{t("Net income counts from {date}, the start of this financial year. Earlier years show as retained earnings.", { date: formatDay(report.year_start, undefined, t.locale) })}</p>
  </>;
}

function TrialBalanceView({ report, href }: { report: TrialBalance; href: (id: number) => string }) {
  const t = useT();
  return <DataTable label={t("Trial balance")} className="report-table"><thead><tr><th>{t("Account")}</th><th className="numeric">{t("Debit")}</th><th className="numeric">{t("Credit")}</th></tr></thead>
    <tbody>{report.rows.map((row) => <tr key={row.id}><th scope="row">{row.id ? <Link href={href(row.id)}>{accountLabel(row)}</Link> : t(row.name)}</th>
      <td className="numeric">{row.debit_cents ? money(row.debit_cents) : ""}</td><td className="numeric">{row.credit_cents ? money(row.credit_cents) : ""}</td></tr>)}</tbody>
    <tfoot><tr className="report-total"><th scope="row">{t("Total")}</th><td className="numeric">{money(report.total_debit_cents)}</td><td className="numeric">{money(report.total_credit_cents)}</td></tr></tfoot>
  </DataTable>;
}

function GeneralLedgerView({ report }: { report: GeneralLedger }) {
  const t = useT();
  if (!report.accounts.length) return <p className="muted report-note">{t("No entries in this period.")}</p>;
  return <>
    {report.truncated && <p className="notice" role="status">{t("This period has more lines than fit on one page. Choose one account or a shorter range to see them all.")}</p>}
    {report.accounts.map((account) => <section key={account.id} className="ledger-account">
      <h2><Link href={`/admin/accounting/accounts/${account.id}`}>{accountLabel(account)}</Link></h2>
      <DataTable label={account.name} className="report-table"><thead><tr><th>{t("Date")}</th><th>{t("Entry")}</th><th className="numeric">{t("Debit")}</th><th className="numeric">{t("Credit")}</th><th className="numeric">{t("Balance")}</th></tr></thead>
        <tbody>
          <tr className="report-subtotal"><td colSpan={4}>{t("Opening balance")}</td><td className="numeric">{money(account.opening_cents)}</td></tr>
          {account.lines.map((line, index) => <tr key={`${line.entry_id}-${index}`}>
            <td>{formatDay(line.date, undefined, t.locale)}</td>
            <td><Link href={`/admin/accounting/journal/${line.entry_id}`}>{t(line.memo ?? sourceLabels[line.source_type])}</Link>{line.number && <div><small>{line.number}</small></div>}</td>
            <td className="numeric">{line.debit_cents ? money(line.debit_cents) : ""}</td><td className="numeric">{line.credit_cents ? money(line.credit_cents) : ""}</td>
            <td className="numeric">{money(line.balance_cents)}</td></tr>)}
        </tbody>
        <tfoot><tr className="report-total"><th scope="row" colSpan={2}>{t("Closing balance")}</th><td className="numeric">{money(account.debit_cents)}</td><td className="numeric">{money(account.credit_cents)}</td><td className="numeric">{money(account.closing_cents)}</td></tr></tfoot>
      </DataTable>
    </section>)}
  </>;
}

export default async function AccountingReports({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  await requirePermission("accounting.view");
  const raw = await searchParams;
  const name: ReportName = raw.report && (raw.report in reportNames || isTableReport(raw.report)) ? raw.report as ReportName : "profit-and-loss";
  const basis = raw.basis === "cash" || raw.basis === "accrual" ? raw.basis as Basis : "";
  const from = isDay(raw.from), to = isDay(raw.to);
  const account = raw.account && /^\d{1,15}$/.test(raw.account) ? raw.account : "";
  const query = Object.fromEntries(Object.entries({ from, to, basis, account: name === "general-ledger" || name === "credit-cards" ? account : "" }).filter(([, value]) => value));
  const [chart, result] = await Promise.all([
    crmApi<ChartOfAccounts>("/accounting/accounts"),
    crmApi<{ data: AccountingReport }>(`/accounting/reports/${name}?${new URLSearchParams(query)}`).then((value) => ({ report: value.data, error: null }))
      .catch((error) => { if (error instanceof ApiError && error.status === 422) return { report: null, error: Object.values(error.fields).flat()[0] ?? t("Check the dates.") }; throw error; }),
  ]);
  const report = result.report;
  const names: Record<string, string> = { ...reportNames, ...tableReportNames };
  const pointInTime = dayReports.includes(name), cards = chart.data.filter(({ type }) => type === "credit_card");
  const reportHref = (key: string) => `/admin/accounting/reports?${new URLSearchParams({ report: key, ...Object.fromEntries(Object.entries({ from, to, basis }).filter(([, value]) => value)) })}`;
  const ledgerHref = (id: number) => `/admin/accounting/reports?${new URLSearchParams({ report: "general-ledger", account: String(id), ...(report && "from" in report ? { from: report.from, to: report.to } : {}) })}`;
  const exportFrom = report && "from" in report ? report.from : "", exportTo = report && "to" in report ? report.to : "";
  const period = report ? ("as_of" in report ? t("As of {date}", { date: formatDay(report.as_of, undefined, t.locale) }) : t("{date} to {date2}", { date: formatDay(report.from, undefined, t.locale), date2: formatDay(report.to, undefined, t.locale) })) : "";
  return <>
    <div className="page-heading"><div><h1>{t(names[name])}</h1><p>{period}{report && "basis" in report && report.basis ? ` · ${t(basisLabels[report.basis])}` : ""}</p></div>
      <div className="heading-actions">{isTableReport(name) && report && <a className={buttonClass()} href={`/accounting-report/${name}?${new URLSearchParams(query)}`} download><Download size={16} aria-hidden="true" />{t("Export")}</a>}<PrintButton /></div></div>
    <AccountingTabs current="/admin/accounting/reports" />
    <nav className="segmented scroll-x no-print" aria-label={t("Report")}>
      {Object.entries(reportNames).map(([key, label]) => <Link key={key} href={reportHref(key)} className={key === name ? "active" : undefined} aria-current={key === name ? "page" : undefined}>{t(label)}</Link>)}
    </nav>
    <nav className="report-links no-print" aria-label={t("More reports")}>{Object.entries(tableReportNames).map(([key, label]) => <Link key={key} href={reportHref(key)} className={key === name ? "chip selected" : "chip"} aria-current={key === name ? "page" : undefined}>{t(label)}</Link>)}</nav>
    <Panel>
      <form className="filter-bar expense-filters no-print" action="/admin/accounting/reports">
        <input type="hidden" name="report" value={name} />
        {!pointInTime && <label className="compact-field">{t("From")}<input type="date" name="from" defaultValue={from || (report && "from" in report ? report.from : "")} /></label>}
        <label className="compact-field">{pointInTime ? t("As of") : t("To")}<input type="date" name="to" defaultValue={to || (report ? ("as_of" in report ? report.as_of : report.to) : "")} /></label>
        {basisReports.includes(name) && <label className="compact-field">{t("Basis")}<select name="basis" defaultValue={basis || (report && "basis" in report && report.basis ? report.basis : "accrual")}>
          {Object.entries(basisLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>}
        {name === "general-ledger" && <label className="compact-field">{t("Account")}<select name="account" defaultValue={account}><option value="">{t("Every account")}</option>
          {chart.data.map((item) => <option key={item.id} value={item.id}>{accountLabel(item)}</option>)}</select></label>}
        {name === "credit-cards" && cards.length > 1 && <label className="compact-field">{t("Card")}<select name="account" defaultValue={account}><option value="">{t("Every card")}</option>{cards.map((item) => <option key={item.id} value={item.id}>{accountLabel(item)}</option>)}</select></label>}
        <button className="button secondary">{t("Show")}</button>
      </form>
      {result.error && <p className="notice error" role="alert">{result.error}</p>}
      {report?.report === "profit-and-loss" && <ProfitAndLossView report={report} href={ledgerHref} />}
      {report?.report === "balance-sheet" && <BalanceSheetView report={report} href={ledgerHref} />}
      {report?.report === "trial-balance" && <TrialBalanceView report={report} href={ledgerHref} />}
      {report?.report === "general-ledger" && <GeneralLedgerView report={report} />}
      {report && "tables" in report && <ReportTables report={report} accountHref={ledgerHref} />}
      {name === "credit-cards" && cards.length === 0 && <p className="notice info">{t("Add each company card once under Accounts, with the type Credit card. Then choose it under Paid with on an expense, or connect it under Banking.")}</p>}
      {report && "basis" in report && report.basis === "cash" && <p className="muted report-note">{t("Cash basis: income is counted when customers pay, and unpaid invoices and credit notes are left out.")}</p>}
    </Panel>
    <Panel className="no-print export-panel" aria-labelledby="quickbooks-export">
      <h2 id="quickbooks-export">{t("Export for QuickBooks")}</h2>
      <p className="muted">{exportFrom ? t("For your accountant. The journal covers {date} to {date2}; change the dates above to export another period. Add any new accounts in QuickBooks first, or import the chart of accounts.", { date: formatDay(exportFrom, undefined, t.locale), date2: formatDay(exportTo, undefined, t.locale) }) : t("For your accountant. The journal covers this financial year to date; change the dates above to export another period. Add any new accounts in QuickBooks first, or import the chart of accounts.")}</p>
      <ul className="plain-list export-links">{(Object.keys(exportFiles) as ExportFile[]).map((file) => <li key={file}>
        <a href={`/accounting-export/${file}${exportFiles[file].dated && exportFrom ? `?${new URLSearchParams({ from: exportFrom, to: exportTo })}` : ""}`} download>{t(exportFiles[file].label)}</a></li>)}</ul>
    </Panel>
  </>;
}
