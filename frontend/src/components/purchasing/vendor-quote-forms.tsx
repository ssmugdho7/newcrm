"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Check, PackagePlus, RotateCcw, X } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { changeVendorQuote, saveVendorQuote, type BillState } from "@/lib/vendor-bill-actions";
import { vendorTypeLabels, type OrderOptions } from "@/lib/purchasing";
import { todayInNewYork } from "@/lib/sales";
import type { VendorQuote } from "@/lib/vendor-bills";

export function QuoteForm({ quote, options, vendor }: { quote?: VendorQuote; options: OrderOptions; vendor?: number | null }) {
  const [state, action, pending] = useActionState<BillState, FormData>(saveVendorQuote.bind(null, quote?.id ?? null, quote?.revision ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  const vendors = quote?.vendor && !options.vendors.some((entry) => entry.id === quote.vendor!.id) ? [quote.vendor, ...options.vendors] : options.vendors;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">Subcontractor or supplier<select name="vendor_id" required defaultValue={quote?.vendor?.id ?? vendor ?? ""}>
        <option value="" disabled>Choose…</option>
        {vendors.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} ({vendorTypeLabels[entry.type]})</option>)}</select>{error("vendor_id")}</label>
      <label className="field">Their quote number (optional)<input name="number" maxLength={60} defaultValue={quote?.number ?? ""} /></label>
    </div>
    <div className="form-grid">
      <label className="field">Project<select name="project_id" defaultValue={quote?.project?.id ?? ""}>
        <option value="">No project</option>{options.projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>{error("project_id")}</label>
      <label className="field">Amount<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={14} defaultValue={quote?.amount_cents ? (quote.amount_cents / 100).toFixed(2) : ""} placeholder="0.00" /></span>{error("amount_cents")}</label>
    </div>
    <label className="field">What is it for?<input name="title" required maxLength={180} defaultValue={quote?.title} placeholder="Tear-off and reroof" />{error("title")}</label>
    <div className="form-grid">
      <label className="field">Quote date<input type="date" name="quoted_on" defaultValue={quote?.quoted_on ?? todayInNewYork()} /></label>
      <label className="field">Good until (optional)<input type="date" name="valid_until" defaultValue={quote?.valid_until ?? ""} />{error("valid_until")}</label>
    </div>
    <label className="field">Notes<textarea name="notes" rows={3} maxLength={3000} defaultValue={quote?.notes ?? ""} placeholder="What's included, exclusions, lead time" /></label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="form-actions">
      {!quote && <Link className={buttonClass()} href="/admin/vendor-quotes">Cancel</Link>}
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : quote ? "Save quote" : "Add quote"}</Button>
    </div>
  </form></Panel>;
}

function Step({ quote, operation, label, icon, variant = "secondary" }: { quote: VendorQuote; operation: "accept" | "decline" | "reopen" | "order"; label: string; icon: React.ReactNode; variant?: "primary" | "secondary" }) {
  const [state, action, pending] = useActionState(changeVendorQuote.bind(null, quote.id, quote.revision, operation), {});
  return <form action={action} className="sales-publish">
    <Button variant={variant} disabled={pending}>{icon}{pending ? "Saving…" : label}</Button>
    {state.message && !state.saved && <p role="alert" className="field-error">{state.message}</p>}
  </form>;
}

export function QuoteControls({ quote }: { quote: VendorQuote }) {
  return <div className="sales-controls">
    {quote.status === "received" && <>
      <Step quote={quote} operation="accept" variant="primary" label="Accept quote" icon={<Check size={16} aria-hidden="true" />} />
      <Step quote={quote} operation="decline" label="Decline" icon={<X size={16} aria-hidden="true" />} />
    </>}
    {quote.status === "accepted" && !quote.order && quote.vendor?.active && <Step quote={quote} operation="order" variant="primary" label="Turn into an order" icon={<PackagePlus size={16} aria-hidden="true" />} />}
    {quote.order && <Link className={buttonClass()} href={`/admin/purchase-orders/${quote.order.id}`}>View order {quote.order.number}</Link>}
    {quote.status !== "received" && !quote.order && <Step quote={quote} operation="reopen" label="Reopen" icon={<RotateCcw size={16} aria-hidden="true" />} />}
    <DeleteDialog quiet label="Delete" title="Delete this quote?" description="It moves to Trash. An order made from it stays."
      action={changeVendorQuote.bind(null, quote.id, quote.revision, "delete")} />
  </div>;
}
