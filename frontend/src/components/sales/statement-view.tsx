import Link from "next/link";
import { Panel, DataTable, Button } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { formatDay, usd } from "@/lib/sales";
import type { Statement } from "@/lib/statements";
import { english, type T } from "@/lib/i18n";

/** A customer's account statement: balance carried in, the period's lines with a running balance, and the balance due. */
export function StatementView({ statement: s, action, documentBase, t = english }: { statement: Statement; action: string; documentBase: string; t?: T }) {
  const day = (value: string) => formatDay(value, undefined, t.locale);
  const period = t("{from} to {to}", { from: day(s.from), to: day(s.to) });
  return <>
    <form method="get" action={action} className="statement-range no-print" aria-label={t("Statement period")}>
      <label className="field">{t("From")}<input type="date" name="from" defaultValue={s.from} required /></label>
      <label className="field">{t("To")}<input type="date" name="to" defaultValue={s.to} required /></label>
      <Button type="submit">{t("Show")}</Button>
      <PrintButton />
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
