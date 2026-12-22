import Link from "next/link";
import { CalendarClock, Repeat } from "lucide-react";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { formatDay, formatQuantity, formatRate, lineCents, paymentLabels, recurrenceLabels, salesLabels, taxLabel, usd, type SalesDocument } from "@/lib/sales";
import type { Page } from "@/lib/crm";
import { english, type T } from "@/lib/i18n";

const paymentTone = { unpaid: "pill-contacted", partial: "pill-qualified", paid: "pill-won", overdue: "pill-lost" } as const;
const scheduleTone = paymentTone;

export function StatusPills({ document, t = english }: { document: SalesDocument; t?: T }) {
  return <span className="pill-row">
    {document.payment_status
      ? <span className={`pill ${paymentTone[document.payment_status]}`}>{t(paymentLabels[document.payment_status])}</span>
      : <span className={`pill pill-${document.status === "draft" ? "new" : document.status === "void" ? "closed" : "won"}`}>{t(salesLabels[document.status])}</span>}
    {document.recurrence && <span className="pill pill-repeat" title={t(recurrenceLabels[document.recurrence])}><Repeat size={12} aria-hidden="true" /> {t("Repeats")}</span>}
  </span>;
}

export function SalesList({ records, base, pageHref, t = english }: { records: Page<SalesDocument>; base: string; pageHref?: (page: number) => string; t?: T }) {
  const href = pageHref ?? ((page: number) => `${base}?page=${page}`);
  return <Panel>
    {records.data.length ? <DataTable label={t("Sales documents")} className="rows-on-phone"><thead><tr><th>{t("Document")}</th><th>{t("Status")}</th><th>{t("Date")}</th><th className="numeric">{t("Total")}</th><th className="numeric">{t("Balance due")}</th></tr></thead>
      <tbody>{records.data.map((doc) => <tr key={doc.id}>
        <th scope="row"><Link href={`${base}/${doc.id}`}>{doc.title}</Link><div><small>{doc.number}{doc.customer && !base.startsWith("/portal") && ` · ${doc.customer.name}`}</small></div></th>
        <td><StatusPills document={doc} t={t} /></td>
        <td data-label={t("Date")}>{doc.issue_date ? formatDay(doc.issue_date, undefined, t.locale) : "—"}{doc.due_date && doc.kind === "invoice" && doc.status === "published" && doc.balance_cents > 0 && <div><small>{t("Due {date}", { date: formatDay(doc.due_date, undefined, t.locale) })}</small></div>}</td>
        <td className="numeric" data-label={t("Total")}>{usd(doc.total_cents)}</td>
        <td className="numeric" data-label={t("Balance due")}>{doc.kind === "invoice" && doc.status === "published" ? <strong className={doc.balance_cents ? undefined : "muted"}>{usd(doc.balance_cents)}</strong> : <span className="muted">—</span>}</td>
      </tr>)}</tbody></DataTable>
      : <div className="empty-state"><CalendarClock size={28} /><h3>{t("No documents here")}</h3><p>{base.startsWith("/portal") ? t("Estimates and invoices shared with you will appear here.") : t("Try another filter, or create a new estimate or invoice.")}</p></div>}
    {records.meta.last_page > 1 && <nav className="table-footer" aria-label={t("Document pages")}>
      {records.meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={href(records.meta.current_page - 1)}>{t("Previous")}</Link>}
      <span>{t("Page {page} of {pages}", { page: records.meta.current_page, pages: records.meta.last_page })}</span>
      {records.meta.current_page < records.meta.last_page && <Link className={buttonClass({ size: "compact" })} href={href(records.meta.current_page + 1)}>{t("Next")}</Link>}
    </nav>}
  </Panel>;
}

export function SalesFacts({ document, t = english }: { document: SalesDocument; t?: T }) {
  const day = (value: string) => formatDay(value, undefined, t.locale);
  const facts: [string, string][] = [];
  if (document.issue_date) facts.push([t("Issued"), day(document.issue_date)]);
  if (document.due_date) facts.push([document.kind === "invoice" ? t("Due") : t("Valid until"), day(document.due_date)]);
  if (document.recurrence) facts.push([t("Repeats"), t(recurrenceLabels[document.recurrence]) + (document.recurrence_ends_on ? ` ${t("until {date}", { date: day(document.recurrence_ends_on) })}` : "")]);
  if (document.kind === "invoice" && document.status === "published") facts.push([t("Balance due"), usd(document.balance_cents)]);
  if (document.kind === "credit_note" && document.status === "published" && document.credit_left_cents !== undefined) facts.push([t("Credit left"), usd(document.credit_left_cents)]);
  return facts.length ? <dl className="sales-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null;
}

export function SalesDetail({ document, t = english }: { document: SalesDocument; t?: T }) {
  const invoice = document.kind === "invoice" && document.status === "published";
  return <Panel className="sales-sheet">
    <DataTable label={t("Document line items")}><thead><tr><th>{t("Description")}</th><th className="numeric">{t("Qty")}</th><th className="numeric">{t("Unit price")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
      <tbody>{document.items?.map((item, index) => <tr key={index}><th scope="row">{item.description}{item.taxes?.length ? <small className="muted line-taxes">{item.taxes.map(taxLabel).join(" · ")}</small> : null}</th>
        <td className="numeric">{formatQuantity(item.quantity)}</td><td className="numeric">{usd(item.unit_cents)}</td><td className="numeric">{usd(lineCents(item.quantity, item.unit_cents))}</td></tr>)}</tbody>
    </DataTable>
    <dl className="sales-totals sheet">
      {(document.discount_cents > 0 || document.tax_cents > 0) && <div><dt>{t("Subtotal")}</dt><dd>{usd(document.subtotal_cents)}</dd></div>}
      {document.discount_cents > 0 && <div><dt>{t("Discount")}</dt><dd>−{usd(document.discount_cents)}</dd></div>}
      {(document.tax_breakdown ?? (document.tax_cents > 0 ? [{ name: t("Tax"), rate_milli: document.tax_basis_points * 10, cents: document.tax_cents }] : []))
        .map((row) => <div key={`${row.name}|${row.rate_milli}`}><dt>{row.name} ({formatRate(row.rate_milli)})</dt><dd>{usd(row.cents)}</dd></div>)}
      {(document.adjustment_cents ?? 0) !== 0 && <div><dt>{t("Adjustment")}</dt><dd>{(document.adjustment_cents ?? 0) < 0 ? "−" : ""}{usd(Math.abs(document.adjustment_cents ?? 0))}</dd></div>}
      <div className="grand"><dt>{t("Total")}</dt><dd>{usd(document.total_cents)}</dd></div>
      {invoice && document.paid_cents > 0 && <div><dt>{t("Paid")}</dt><dd>−{usd(document.paid_cents)}</dd></div>}
      {invoice && <div className="due"><dt>{t("Balance due")}</dt><dd>{usd(document.balance_cents)}</dd></div>}
      {invoice && (document.due_now_cents ?? 0) > 0 && (document.due_now_cents ?? 0) < document.balance_cents && <div className="due"><dt>{t("Due now")}</dt><dd>{usd(document.due_now_cents ?? 0)}</dd></div>}
    </dl>
    {invoice && document.total_cents > 0 && <div className="paid-meter" role="img" aria-label={t("{percent}% paid", { percent: Math.round(document.paid_cents / document.total_cents * 100) })}>
      <span style={{ width: `${Math.min(100, document.paid_cents / document.total_cents * 100)}%` }} /></div>}
    {document.schedule && document.schedule.length > 0 && <section className="sales-schedule" aria-labelledby={`schedule-${document.id}`}>
      <h2 id={`schedule-${document.id}`}>{t("Payment schedule")}</h2>
      <DataTable label={t("Payment schedule")}><thead><tr><th>{t("Instalment")}</th><th>{t("Due")}</th><th className="numeric">{t("Amount")}</th>{invoice && <th>{t("Status")}</th>}</tr></thead>
        <tbody>{document.schedule.map((step, index) => <tr key={index}>
          <th scope="row">{t(step.label)} {step.percent_bp !== null && <small className="muted">({step.percent_bp / 100}%)</small>}</th>
          <td>{step.due_date ? formatDay(step.due_date, undefined, t.locale) : step.due_days !== null ? t("{days} days after issue", { days: step.due_days }) : t("No date set")}</td>
          <td className="numeric">{usd(step.amount_cents)}</td>
          {invoice && <td><span className={`pill ${scheduleTone[step.status]}`}>{t(paymentLabels[step.status])}</span></td>}
        </tr>)}</tbody>
      </DataTable>
    </section>}
    {document.notes && <p className="sales-notes">{document.notes}</p>}
  </Panel>;
}
