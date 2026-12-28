"use client";
import { useActionState, useState } from "react";
import Link from "@/platform/link";
import { Button, DataTable, Panel } from "../ui";
import { applyCredit } from "@/lib/sales-actions";
import { formatDay, usd, type SalesDocument } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

/** Use a credit note to pay down the same customer's open invoices, and show where it was used. */
export function ApplyCreditPanel({ credit, invoices }: { credit: SalesDocument; invoices: SalesDocument[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(applyCredit.bind(null, credit.id), {});
  const left = credit.credit_left_cents ?? 0;
  const [invoiceId, setInvoiceId] = useState(invoices[0]?.id ?? 0);
  const chosen = invoices.find((invoice) => invoice.id === invoiceId);
  const suggested = chosen ? Math.min(left, chosen.balance_cents) : 0;
  return <Panel className="lead-form">
    <h2>{t("Use this credit")}</h2>
    {left > 0 && credit.status === "published" && (invoices.length
      ? <form action={action} className="form-stack" key={`${invoiceId}-${left}`}>
        <div className="form-grid">
          <label className="field">{t("Invoice")}<select name="invoice" value={invoiceId} onChange={(event) => setInvoiceId(Number(event.target.value))}>
            {invoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.number} · {invoice.title} · {t("{amount} due", { amount: usd(invoice.balance_cents) })}</option>)}</select></label>
          <label className="field">{t("Amount")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={12} defaultValue={(suggested / 100).toFixed(2)} /></span></label>
        </div>
        {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
        <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Applying…") : t("Apply credit")}</Button></div>
      </form>
      : <p className="field-hint">{t("This customer has no published invoice with a balance due.")}</p>)}
    {left === 0 && <p className="field-hint">{t("All of this credit has been used.")}</p>}
    {(credit.applied_to?.length ?? 0) > 0 && <DataTable label={t("Where this credit was used")}><thead><tr><th>{t("Date")}</th><th>{t("Invoice")}</th><th className="numeric">{t("Amount")}</th></tr></thead>
      <tbody>{credit.applied_to!.map((use) => <tr key={use.id}><td>{formatDay(use.paid_on, undefined, t.locale)}</td>
        <td>{use.invoice ? <Link href={`/admin/sales/${use.invoice.id}`}>{use.invoice.number}</Link> : "—"}</td><td className="numeric">{usd(use.amount_cents)}</td></tr>)}</tbody></DataTable>}
    <p className="field-hint">{t("To undo a use, remove the credit payment on that invoice.")}</p>
  </Panel>;
}
