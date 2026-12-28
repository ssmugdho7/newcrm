import Link from "@/platform/link";
import { Panel, DataTable, Button } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { formatDay, usd } from "@/lib/sales";
import type { ReactNode } from "react";
import type { Statement } from "@/lib/statements";
import { useT } from "#use-t";

/** A customer's account statement: balance carried in, the period's lines with a running balance, and the balance due. */
export function StatementView({ statement: s, action, documentBase, tab, tools }: { statement: Statement; action: string; documentBase: string; /** The tab of the customer page it is on. */ tab?: string; tools?: ReactNode }) {
  const t = useT();
  const day = (value: string) => formatDay(value, undefined, t.locale);
  const period = t("{from} to {to}", { from: day(s.from), to: day(s.to) });
  return <>
    <form method="get" action={action} className="statement-range no-print" aria-label={t("Statement period")}>
      {tab && <input type="hidden" name="tab" value={tab} />}
      <label className="field">{t("From")}<input type="date" name="from" defaultValue={s.from} required /></label>
      <label className="field">{t("To")}<input type="date" name="to" defaultValue={s.to} required /></label>
      <Button type="submit">{t("Show")}</Button>
      {tools ?? <PrintButton />}
    </form>
    <Panel className="statement" aria-labelledby="statement-heading">
      <header className="statement-head"><div><h2 id="statement-heading">{t("Statement for {name}", { name: s.customer.name })}</h2><p>{period}</p></div></header>
      <dl className="sales-totals statement-summary">
        <div><dt>{t("Balance on {date}", { date: day(s.from) })}</dt><dd>{usd(s.opening_balance_cents)}</dd></div>
        <div><dt>{t("Invoiced")}</dt><dd>{usd(s.invoiced_cents)}</dd></div>
        <div><dt>{t("Paid")}</dt><dd>{usd(s.paid_cents)}</dd></div>
        {s.credited_cents > 0 && <div><dt>{t("Credit notes")}</dt><dd>{usd(s.credited_cents)}</dd></div>}
        <div className="due"><dt>{t("Balance due on {date}", { date: day(s.to) })}</dt><dd>{usd(s.balance_due_cents)}</dd></div>
      </dl>
      {s.aging && Object.values(s.aging).some((cents) => cents > 0) && <section aria-labelledby="aging-heading"><h3 id="aging-heading" className="statement-aging-title">{t("What is still open today")}</h3><dl className="statement-aging">
        {([["current", t("Not due yet")], ["days_30", t("1 to 30 days late")], ["days_60", t("31 to 60 days late")], ["older", t("Over 60 days late")]] as const).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{usd(s.aging![key])}</dd></div>)}</dl></section>}
      <DataTable label={t("Statement lines, {period}", { period })} className="statement-table">
        <thead><tr><th scope="col">{t("Date")}</th><th scope="col">{t("Details")}</th><th scope="col" className="numeric">{t("Amount")}</th><th scope="col" className="numeric">{t("Payments")}</th><th scope="col" className="numeric">{t("Balance")}</th></tr></thead>
        <tbody>
          <tr className="statement-opening"><td>{day(s.from)}</td><td>{t("Balance carried in")}</td><td /><td /><td className="numeric">{usd(s.opening_balance_cents)}</td></tr>
          {s.lines.map((line) => <tr key={`${line.type}-${line.id}`}>
            <td>{day(line.date)}</td>
            <td>{line.type === "invoice" ? <Link href={`${documentBase}/${line.document_id}`}>{line.description}</Link> : line.description}</td>
            <td className="numeric">{line.amount_cents > 0 ? usd(line.amount_cents) : ""}</td>
            <td className="numeric">{line.amount_cents < 0 ? usd(-line.amount_cents) : ""}</td>
            <td className="numeric">{usd(line.balance_cents)}</td>
          </tr>)}
          {s.lines.length === 0 && <tr><td colSpan={5} className="statement-empty">{t("No invoices, payments or credit notes in this period.")}</td></tr>}
        </tbody>
      </DataTable>
    </Panel>
  </>;
}
