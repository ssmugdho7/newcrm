"use client";
import Link from "@/platform/link";
import { useActionState } from "react";
import { Check, PackagePlus, RotateCcw, X } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { changeVendorQuote, saveVendorQuote, type BillState } from "@/lib/vendor-bill-actions";
import { vendorTypeLabels, type OrderOptions } from "@/lib/purchasing";
import { todayInNewYork } from "@/lib/sales";
import type { VendorQuote } from "@/lib/vendor-bills";
import { useT } from "@/components/i18n-provider";

export function QuoteForm({ quote, options, vendor }: { quote?: VendorQuote; options: OrderOptions; vendor?: number | null }) {
  const t = useT();
  const [state, action, pending] = useActionState<BillState, FormData>(saveVendorQuote.bind(null, quote?.id ?? null, quote?.revision ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  const vendors = quote?.vendor && !options.vendors.some((entry) => entry.id === quote.vendor!.id) ? [quote.vendor, ...options.vendors] : options.vendors;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("Subcontractor or supplier")}<select name="vendor_id" required defaultValue={quote?.vendor?.id ?? vendor ?? ""}>
        <option value="" disabled>{t("Choose…")}</option>
        {vendors.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} ({t(vendorTypeLabels[entry.type])})</option>)}</select>{error("vendor_id")}</label>
      <label className="field">{t("Their quote number (optional)")}<input name="number" maxLength={60} defaultValue={quote?.number ?? ""} /></label>
    </div>
    <div className="form-grid">
      <label className="field">{t("Project")}<select name="project_id" defaultValue={quote?.project?.id ?? ""}>
        <option value="">{t("No project")}</option>{options.projects.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>{error("project_id")}</label>
      <label className="field">{t("Amount")}<span className="money-input"><span aria-hidden="true">$</span><input name="amount" inputMode="decimal" required maxLength={14} defaultValue={quote?.amount_cents ? (quote.amount_cents / 100).toFixed(2) : ""} placeholder="0.00" /></span>{error("amount_cents")}</label>
    </div>
    <label className="field">{t("What is it for?")}<input name="title" required maxLength={180} defaultValue={quote?.title} placeholder={t("Tear-off and reroof")} />{error("title")}</label>
    <div className="form-grid">
      <label className="field">{t("Quote date")}<input type="date" name="quoted_on" defaultValue={quote?.quoted_on ?? todayInNewYork()} /></label>
      <label className="field">{t("Good until (optional)")}<input type="date" name="valid_until" defaultValue={quote?.valid_until ?? ""} />{error("valid_until")}</label>
    </div>
    <label className="field">{t("Notes")}<textarea name="notes" rows={3} maxLength={3000} defaultValue={quote?.notes ?? ""} placeholder={t("What's included, exclusions, lead time")} /></label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions">
      {!quote && <Link className={buttonClass()} href="/admin/vendor-quotes">{t("Cancel")}</Link>}
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : quote ? t("Save quote") : t("Add quote")}</Button>
    </div>
  </form></Panel>;
}

function Step({ quote, operation, label, icon, variant = "secondary" }: { quote: VendorQuote; operation: "accept" | "decline" | "reopen" | "order"; label: string; icon: React.ReactNode; variant?: "primary" | "secondary" }) {
  const t = useT();
  const [state, action, pending] = useActionState(changeVendorQuote.bind(null, quote.id, quote.revision, operation), {});
  return <form action={action} className="sales-publish">
    <Button variant={variant} disabled={pending}>{icon}{pending ? t("Saving…") : label}</Button>
    {state.message && !state.saved && <p role="alert" className="field-error">{t(state.message)}</p>}
  </form>;
}

export function QuoteControls({ quote }: { quote: VendorQuote }) {
  const t = useT();
  return <div className="sales-controls">
    {quote.status === "received" && <>
      <Step quote={quote} operation="accept" variant="primary" label={t("Accept quote")} icon={<Check size={16} aria-hidden="true" />} />
      <Step quote={quote} operation="decline" label={t("Decline")} icon={<X size={16} aria-hidden="true" />} />
    </>}
    {quote.status === "accepted" && !quote.order && quote.vendor?.active && <Step quote={quote} operation="order" variant="primary" label={t("Turn into an order")} icon={<PackagePlus size={16} aria-hidden="true" />} />}
    {quote.order && <Link className={buttonClass()} href={`/admin/purchase-orders/${quote.order.id}`}>{t("View order {number}", { number: quote.order.number })}</Link>}
    {quote.status !== "received" && !quote.order && <Step quote={quote} operation="reopen" label={t("Reopen")} icon={<RotateCcw size={16} aria-hidden="true" />} />}
    <DeleteDialog quiet label={t("Delete")} title={t("Delete this quote?")} description={t("It moves to Trash. An order made from it stays.")}
      action={changeVendorQuote.bind(null, quote.id, quote.revision, "delete")} />
  </div>;
}
