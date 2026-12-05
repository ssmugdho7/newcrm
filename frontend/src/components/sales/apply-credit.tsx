"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { Button, DataTable, Panel } from "../ui";
import { applyCredit } from "@/lib/sales-actions";
import { formatDay, usd, type SalesDocument } from "@/lib/sales";

/** Use a credit note to pay down the same customer's open invoices, and show where it was used. */
export function ApplyCreditPanel({ credit, invoices }: { credit: SalesDocument; invoices: SalesDocument[] }) {
  const [state, action, pending] = useActionState(applyCredit.bind(null, credit.id), {});
  const left = credit.credit_left_cents ?? 0;
  const [invoiceId, setInvoiceId] = useState(invoices[0]?.id ?? 0);
  const chosen = invoices.find((invoice) => invoice.id === invoiceId);
  const suggested = chosen ? Math.min(left, chosen.balance_cents) : 0;
  return <Panel className="lead-form">
    <h2>Use this credit</h2>
    {left > 0 && credit.status === "published" && (invoices.length
      ? <form action={action} className="form-stack" key={`${invoiceId}-${left}`}>
        <div className="form-grid">
          <label className="field">Invoice<select name="invoice" value={invoiceId} onChange={(event) => setInvoiceId(Number(event.target.value))}>
            {invoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.number} · {invoice.title} · {usd(invoice.balance_cents)} due</option>)}</select></label>
          <label className="field">Amount<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={12} defaultValue={(suggested / 100).toFixed(2)} /></span></label>
        </div>
        {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p>}
        <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Applying…" : "Apply credit"}</Button></div>
      </form>
      : <p className="field-hint">This customer has no published invoice with a balance due.</p>)}
    {left === 0 && <p className="field-hint">All of this credit has been used.</p>}
    {(credit.applied_to?.length ?? 0) > 0 && <DataTable label="Where this credit was used"><thead><tr><th>Date</th><th>Invoice</th><th className="numeric">Amount</th></tr></thead>
      <tbody>{credit.applied_to!.map((use) => <tr key={use.id}><td>{formatDay(use.paid_on)}</td>
        <td>{use.invoice ? <Link href={`/admin/sales/${use.invoice.id}`}>{use.invoice.number}</Link> : "—"}</td><td className="numeric">{usd(use.amount_cents)}</td></tr>)}</tbody></DataTable>}
    <p className="field-hint">To undo a use, remove the credit payment on that invoice.</p>
  </Panel>;
}
