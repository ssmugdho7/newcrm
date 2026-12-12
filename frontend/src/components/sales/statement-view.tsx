import Link from "next/link";
import { Panel, DataTable, Button } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { formatDay, usd } from "@/lib/sales";
import type { Statement } from "@/lib/statements";

/** A customer's account statement: balance carried in, the period's lines with a running balance, and the balance due. */
export function StatementView({ statement: s, action, documentBase }: { statement: Statement; action: string; documentBase: string }) {
  const period = `${formatDay(s.from)} to ${formatDay(s.to)}`;
  return <>
    <form method="get" action={action} className="statement-range no-print" aria-label="Statement period">
      <label className="field">From<input type="date" name="from" defaultValue={s.from} required /></label>
      <label className="field">To<input type="date" name="to" defaultValue={s.to} required /></label>
      <Button type="submit">Show</Button>
      <PrintButton />
    </form>
    <Panel className="statement" aria-labelledby="statement-heading">
      <header className="statement-head"><div><h2 id="statement-heading">Statement for {s.customer.name}</h2><p>{period}</p></div></header>
      <dl className="sales-totals statement-summary">
        <div><dt>Balance on {formatDay(s.from)}</dt><dd>{usd(s.opening_balance_cents)}</dd></div>
        <div><dt>Invoiced</dt><dd>{usd(s.invoiced_cents)}</dd></div>
        <div><dt>Paid</dt><dd>{usd(s.paid_cents)}</dd></div>
        {s.credited_cents > 0 && <div><dt>Credit notes</dt><dd>{usd(s.credited_cents)}</dd></div>}
        <div className="due"><dt>Balance due on {formatDay(s.to)}</dt><dd>{usd(s.balance_due_cents)}</dd></div>
      </dl>
      <DataTable label={`Statement lines, ${period}`} className="statement-table">
        <thead><tr><th scope="col">Date</th><th scope="col">Details</th><th scope="col" className="numeric">Amount</th><th scope="col" className="numeric">Payments</th><th scope="col" className="numeric">Balance</th></tr></thead>
        <tbody>
          <tr className="statement-opening"><td>{formatDay(s.from)}</td><td>Balance carried in</td><td /><td /><td className="numeric">{usd(s.opening_balance_cents)}</td></tr>
          {s.lines.map((line) => <tr key={`${line.type}-${line.id}`}>
            <td>{formatDay(line.date)}</td>
            <td>{line.type === "invoice" ? <Link href={`${documentBase}/${line.document_id}`}>{line.description}</Link> : line.description}</td>
            <td className="numeric">{line.amount_cents > 0 ? usd(line.amount_cents) : ""}</td>
            <td className="numeric">{line.amount_cents < 0 ? usd(-line.amount_cents) : ""}</td>
            <td className="numeric">{usd(line.balance_cents)}</td>
          </tr>)}
          {s.lines.length === 0 && <tr><td colSpan={5} className="statement-empty">No invoices, payments or credit notes in this period.</td></tr>}
        </tbody>
      </DataTable>
    </Panel>
  </>;
}
