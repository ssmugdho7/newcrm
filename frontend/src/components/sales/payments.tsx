"use client";
import { useActionState, useState, useTransition } from "react";
import { Banknote, FileText, Trash2 } from "lucide-react";
import { Button, DataTable, IconButton, Panel } from "@/components/ui";
import { recordPayment, removePayment, type SalesState } from "@/lib/sales-actions";
import { useT } from "@/components/i18n-provider";
import { formatDay, paymentMethodLabels, paymentMethods, todayInNewYork, usd, type SalesDocument } from "@/lib/sales";

export function PaymentsPanel({ document, editable, startOpen = false }: { document: SalesDocument; editable: boolean; /** Opened from the Record payment button on top. */ startOpen?: boolean }) {
  const payments = document.payments ?? [];
  const t = useT();
  const [state, action, pending] = useActionState(recordPayment.bind(null, document.id), {});
  const [removal, setRemoval] = useState<SalesState>({});
  const [removing, startRemoving] = useTransition();
  // Open for the current payment count only, so the form closes once a payment lands.
  const [openedAt, setOpenedAt] = useState<number | null>(startOpen ? payments.length : null);
  const open = openedAt === payments.length;
  const canRecord = editable && document.balance_cents > 0;
  return <Panel className="payments-panel" id="payments">
    <header className="panel-heading">
      <div><h2>{t("Payments")}</h2><p>{payments.length ? t("{paid} received of {total}", { paid: usd(document.paid_cents), total: usd(document.total_cents) }) : t("No payments yet.")}</p></div>
      {canRecord && !open && <Button variant="primary" size="compact" onClick={() => setOpenedAt(payments.length)}><Banknote size={15} aria-hidden="true" />{t("Record payment")}</Button>}
    </header>
    {canRecord && open && <form action={action} className="form-stack payment-form">
      <div className="form-grid payment-grid">
        <label className="field">{t("Amount")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required autoFocus defaultValue={(document.balance_cents / 100).toFixed(2)} /></span>{state.fields?.amount_cents && <small className="field-error">{t(state.fields.amount_cents[0])}</small>}</label>
        <label className="field">{t("Date received")}<input type="date" name="paid_on" required max={todayInNewYork()} defaultValue={todayInNewYork()} />{state.fields?.paid_on && <small className="field-error">{t(state.fields.paid_on[0])}</small>}</label>
        <label className="field">{t("Method")}<select name="method" defaultValue="bank_transfer">{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <label className="field">{t("Reference")}<input name="reference" maxLength={120} placeholder={t("Check number or transaction ID")} /></label>
      </div>
      <label className="field">{t("Internal note")}<input name="note" maxLength={500} placeholder={t("Only staff can see this")} /></label>
      {state.message && !state.saved && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" onClick={() => setOpenedAt(null)}>{t("Cancel")}</Button><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save payment")}</Button></div>
    </form>}
    {(state.saved || removal.message) && <p className={`notice ${removal.message && !removal.saved ? "error" : "success"}`} role="status">{t(removal.message ?? state.message ?? "")}</p>}
    {payments.length > 0 && <DataTable label={t("Payments")}><thead><tr><th>{t("Date")}</th><th>{t("Method")}</th><th>{t("Reference")}</th><th className="numeric">{t("Amount")}</th>{editable && <th><span className="visually-hidden">{t("Actions")}</span></th>}</tr></thead>
      <tbody>{payments.map((payment) => <tr key={payment.id}>
        <td>{formatDay(payment.paid_on, undefined, t.locale)}{editable && payment.recorded_by && <div><small>{t("Recorded by {recorded_by}", { recorded_by: payment.recorded_by })}</small></div>}{editable && !payment.recorded_by && payment.method === "square" && <div><small>{t("Paid online by the customer")}</small></div>}</td>
        <td>{t(paymentMethodLabels[payment.method] ?? payment.method)}</td>
        <td>{payment.reference ?? <span className="muted">—</span>}{editable && payment.note && <div><small>{payment.note}</small></div>}</td>
        <td className="numeric"><strong>{usd(payment.amount_cents)}</strong></td>
        {editable && <td className="numeric nowrap"><a className="icon-button" href={`/document-pdf/receipt/${payment.id}?view=1`} target="_blank" rel="noopener noreferrer" aria-label={t("Receipt for the {amount} payment", { amount: usd(payment.amount_cents) })} title={t("Receipt")}><FileText size={16} aria-hidden="true" /></a><IconButton type="button" aria-label={t("Remove {amount} payment from {date}", { amount: usd(payment.amount_cents), date: formatDay(payment.paid_on, undefined, t.locale) })} disabled={removing}
          onClick={() => { if (window.confirm(t("Remove the {amount} payment? The balance goes back up.", { amount: usd(payment.amount_cents) }))) startRemoving(async () => setRemoval(await removePayment(document.id, payment.id))); }}><Trash2 size={16} /></IconButton></td>}
      </tr>)}</tbody></DataTable>}
  </Panel>;
}
