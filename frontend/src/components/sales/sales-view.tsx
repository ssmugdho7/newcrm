import Link from "next/link";
import { CalendarClock, Repeat } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { formatDay, formatQuantity, formatRate, lineCents, paymentLabels, recurrenceLabels, salesLabels, taxLabel, usd, type SalesDocument } from "@/lib/sales";
import type { Page } from "@/lib/crm";

const paymentTone = { unpaid: "pill-contacted", partial: "pill-qualified", paid: "pill-won", overdue: "pill-lost" } as const;
const scheduleTone = paymentTone;

export function StatusPills({ document }: { document: SalesDocument }) {
  return <span className="pill-row">
    {document.payment_status
      ? <span className={`pill ${paymentTone[document.payment_status]}`}>{paymentLabels[document.payment_status]}</span>
      : <span className={`pill pill-${document.status === "draft" ? "new" : document.status === "void" ? "closed" : "won"}`}>{salesLabels[document.status]}</span>}
    {document.recurrence && <span className="pill pill-repeat" title={recurrenceLabels[document.recurrence]}><Repeat size={12} aria-hidden="true" /> Repeats</span>}
  </span>;
}

export function SalesList({ records, base, pageHref }: { records: Page<SalesDocument>; base: string; pageHref?: (page: number) => string }) {
  const href = pageHref ?? ((page: number) => `${base}?page=${page}`);
  return <Panel>
    {records.data.length ? <DataTable label="Sales documents"><thead><tr><th>Document</th><th>Status</th><th>Date</th><th className="numeric">Total</th><th className="numeric">Balance due</th></tr></thead>
      <tbody>{records.data.map((doc) => <tr key={doc.id}>
        <th scope="row"><Link href={`${base}/${doc.id}`}>{doc.title}</Link><div><small>{doc.number}{doc.customer && !base.startsWith("/portal") && ` · ${doc.customer.name}`}</small></div></th>
        <td><StatusPills document={doc} /></td>
        <td>{doc.issue_date ? formatDay(doc.issue_date) : "—"}{doc.due_date && doc.kind === "invoice" && doc.status === "published" && doc.balance_cents > 0 && <div><small>Due {formatDay(doc.due_date)}</small></div>}</td>
        <td className="numeric">{usd(doc.total_cents)}</td>
        <td className="numeric">{doc.kind === "invoice" && doc.status === "published" ? <strong className={doc.balance_cents ? undefined : "muted"}>{usd(doc.balance_cents)}</strong> : <span className="muted">—</span>}</td>
      </tr>)}</tbody></DataTable>
      : <div className="empty-state"><CalendarClock size={28} /><h3>No documents here</h3><p>Try another filter, or create a new estimate or invoice.</p></div>}
    {records.meta.last_page > 1 && <nav className="table-footer" aria-label="Document pages">
      {records.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(records.meta.current_page - 1)}>Previous</Link>}
      <span>Page {records.meta.current_page} of {records.meta.last_page}</span>
      {records.meta.current_page < records.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(records.meta.current_page + 1)}>Next</Link>}
    </nav>}
  </Panel>;
}

export function SalesFacts({ document }: { document: SalesDocument }) {
  const facts: [string, string][] = [];
  if (document.issue_date) facts.push(["Issued", formatDay(document.issue_date)]);
  if (document.due_date) facts.push([document.kind === "invoice" ? "Due" : "Valid until", formatDay(document.due_date)]);
  if (document.recurrence) facts.push(["Repeats", recurrenceLabels[document.recurrence] + (document.recurrence_ends_on ? ` until ${formatDay(document.recurrence_ends_on)}` : "")]);
  if (document.kind === "invoice" && document.status === "published") facts.push(["Balance due", usd(document.balance_cents)]);
  if (document.kind === "credit_note" && document.status === "published" && document.credit_left_cents !== undefined) facts.push(["Credit left", usd(document.credit_left_cents)]);
  return facts.length ? <dl className="sales-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null;
}

export function SalesDetail({ document }: { document: SalesDocument }) {
  const invoice = document.kind === "invoice" && document.status === "published";
  return <Panel className="sales-sheet">
    <DataTable label="Document line items"><thead><tr><th>Description</th><th className="numeric">Qty</th><th className="numeric">Unit price</th><th className="numeric">Amount</th></tr></thead>
      <tbody>{document.items?.map((item, index) => <tr key={index}><th scope="row">{item.description}{item.taxes?.length ? <small className="muted line-taxes">{item.taxes.map(taxLabel).join(" · ")}</small> : null}</th>
        <td className="numeric">{formatQuantity(item.quantity)}</td><td className="numeric">{usd(item.unit_cents)}</td><td className="numeric">{usd(lineCents(item.quantity, item.unit_cents))}</td></tr>)}</tbody>
    </DataTable>
    <dl className="sales-totals sheet">
      {(document.discount_cents > 0 || document.tax_cents > 0) && <div><dt>Subtotal</dt><dd>{usd(document.subtotal_cents)}</dd></div>}
      {document.discount_cents > 0 && <div><dt>Discount</dt><dd>−{usd(document.discount_cents)}</dd></div>}
      {(document.tax_breakdown ?? (document.tax_cents > 0 ? [{ name: "Tax", rate_milli: document.tax_basis_points * 10, cents: document.tax_cents }] : []))
        .map((row) => <div key={`${row.name}|${row.rate_milli}`}><dt>{row.name} ({formatRate(row.rate_milli)})</dt><dd>{usd(row.cents)}</dd></div>)}
      {(document.adjustment_cents ?? 0) !== 0 && <div><dt>Adjustment</dt><dd>{(document.adjustment_cents ?? 0) < 0 ? "−" : ""}{usd(Math.abs(document.adjustment_cents ?? 0))}</dd></div>}
      <div className="grand"><dt>Total</dt><dd>{usd(document.total_cents)}</dd></div>
      {invoice && document.paid_cents > 0 && <div><dt>Paid</dt><dd>−{usd(document.paid_cents)}</dd></div>}
      {invoice && <div className="due"><dt>Balance due</dt><dd>{usd(document.balance_cents)}</dd></div>}
      {invoice && (document.due_now_cents ?? 0) > 0 && (document.due_now_cents ?? 0) < document.balance_cents && <div className="due"><dt>Due now</dt><dd>{usd(document.due_now_cents ?? 0)}</dd></div>}
    </dl>
    {invoice && document.total_cents > 0 && <div className="paid-meter" role="img" aria-label={`${Math.round(document.paid_cents / document.total_cents * 100)}% paid`}>
      <span style={{ width: `${Math.min(100, document.paid_cents / document.total_cents * 100)}%` }} /></div>}
    {document.schedule && document.schedule.length > 0 && <section className="sales-schedule" aria-labelledby={`schedule-${document.id}`}>
      <h2 id={`schedule-${document.id}`}>Payment schedule</h2>
      <DataTable label="Payment schedule"><thead><tr><th>Instalment</th><th>Due</th><th className="numeric">Amount</th>{invoice && <th>Status</th>}</tr></thead>
        <tbody>{document.schedule.map((step, index) => <tr key={index}>
          <th scope="row">{step.label} {step.percent_bp !== null && <small className="muted">({step.percent_bp / 100}%)</small>}</th>
          <td>{step.due_date ? formatDay(step.due_date) : step.due_days !== null ? `${step.due_days} days after issue` : "No date set"}</td>
          <td className="numeric">{usd(step.amount_cents)}</td>
          {invoice && <td><span className={`pill ${scheduleTone[step.status]}`}>{paymentLabels[step.status]}</span></td>}
        </tr>)}</tbody>
      </DataTable>
    </section>}
    {document.notes && <p className="sales-notes">{document.notes}</p>}
  </Panel>;
}
