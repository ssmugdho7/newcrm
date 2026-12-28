"use client";
import Link from "@/platform/link";
import { useActionState, useRef, useState } from "react";
import { Mail, PackageCheck, Plus, Receipt, ReceiptText, Send, X } from "lucide-react";
import { Button, IconButton, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { changePurchaseOrder, emailPurchaseOrder, savePurchaseOrder } from "@/lib/purchasing-actions";
import { CopyLink } from "@/components/purchasing/vendor-contract-forms";
import { vendorTypeLabels, type OrderItemChoice, type OrderOptions, type PurchaseOrder } from "@/lib/purchasing";
import { parseCents, todayInNewYork, usd } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";
import { intlLocale, type T } from "@/lib/i18n";

type Line = { id: number; description: string; quantity: string; price: string };

export function OrderForm({ order, options, vendor }: { order?: PurchaseOrder; options: OrderOptions; vendor?: number | null }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePurchaseOrder.bind(null, order?.id ?? null), {});
  const [items, setItems] = useState<Line[]>(() => (order?.items ?? [{ description: "", quantity: 1, unit_cents: 0 }])
    .map((item, id) => ({ id, description: item.description, quantity: String(item.quantity), price: item.unit_cents ? (item.unit_cents / 100).toFixed(2) : "" })));
  const nextId = useRef(items.length);
  const update = (id: number, change: Partial<Line>) => setItems(items.map((entry) => entry.id === id ? { ...entry, ...change } : entry));
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  const total = items.reduce((sum, item) => sum + (parseCents(item.price) ?? 0) * (Math.round(Number(item.quantity)) || 0), 0);
  const vendors = order?.vendor && !options.vendors.some((entry) => entry.id === order.vendor!.id) ? [order.vendor, ...options.vendors] : options.vendors;
  return <Panel className="lead-form sales-editor"><form action={action} className="form-stack">
    {order && <input type="hidden" name="revision" value={order.revision} />}
    <div className="form-grid">
      <label className="field">{t("Subcontractor or supplier")}<select name="vendor" required defaultValue={order?.vendor?.id ?? vendor ?? ""}>
        <option value="" disabled>{t("Choose…")}</option>
        {vendors.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} ({t(vendorTypeLabels[entry.type])})</option>)}</select>{error("vendor_id")}</label>
      <label className="field">{t("Project")}<select name="project" defaultValue={order?.project?.id ?? ""}>
        <option value="">{t("No project")}</option>{options.projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>{error("project_id")}</label>
    </div>
    <label className="field">{t("What is it for?")}<input name="title" required maxLength={180} defaultValue={order?.title} placeholder={t("Shingles for the Harbor roof")} />{error("title")}</label>
    <div className="form-grid">
      <label className="field">{t("Order date")}<input type="date" name="ordered_on" defaultValue={order?.ordered_on ?? todayInNewYork()} /></label>
      <label className="field">{t("Expected by")}<input type="date" name="expected_on" defaultValue={order?.expected_on ?? ""} />{error("expected_on")}</label>
    </div>
    <h2>{t("Line items")}</h2>
    <div className="sales-lines">
      {items.map((item, index) => <fieldset key={item.id} className="sales-item">
        <legend className="visually-hidden">{t("Item {index}", { index: index + 1 })}</legend>
        <label className="field sales-desc">{t("Description")}<input name="description" required maxLength={200} value={item.description} onChange={(event) => update(item.id, { description: event.target.value })} placeholder={t("Material or work")} /></label>
        <label className="field">{t("Qty")}<input type="number" name="quantity" required min="1" max="100000" step="1" value={item.quantity} onChange={(event) => update(item.id, { quantity: event.target.value })} /></label>
        <label className="field">{t("Unit price")}<span className="money-input"><span aria-hidden="true">$</span><input name="price" inputMode="decimal" required maxLength={12} value={item.price} placeholder="0.00" onChange={(event) => update(item.id, { price: event.target.value })} /></span></label>
        <p className="sales-line-amount" aria-label={t("Item {index} amount", { index: index + 1 })}>{usd((parseCents(item.price) ?? 0) * (Math.round(Number(item.quantity)) || 0))}</p>
        <IconButton type="button" aria-label={t("Remove item {index}", { index: index + 1 })} disabled={items.length < 2} onClick={() => setItems(items.filter((entry) => entry.id !== item.id))}><X size={16} /></IconButton>
      </fieldset>)}
    </div>
    <div className="order-line-actions">
      <Button type="button" size="compact" disabled={items.length >= 60} onClick={() => setItems([...items, { id: nextId.current++, description: "", quantity: "1", price: "" }])}><Plus size={15} aria-hidden="true" />{t("Add line item")}</Button>
      {(options.items ?? []).length > 0 && <SavedItemPicker choices={options.items!} disabled={items.length >= 60} onPick={(choice) => {
        const line = { id: nextId.current++, description: [choice.name, choice.unit && `(per ${choice.unit})`].filter(Boolean).join(" ").slice(0, 200), quantity: "1", price: (choice.cost_cents / 100).toFixed(2) };
        const blank = items.length === 1 && !items[0].description && !items[0].price;
        setItems(blank ? [line] : [...items, line]);
      }} />}
    </div>
    <p className="order-total">{t("Total")} <strong>{usd(total)}</strong></p>
    <label className="field">{t("Notes for the vendor or your team")}<textarea name="notes" rows={3} maxLength={3000} defaultValue={order?.notes ?? ""} /></label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions">
      {!order && <Link className={buttonClass()} href="/admin/purchase-orders">{t("Cancel")}</Link>}
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : order ? t("Save draft") : t("Create draft")}</Button>
    </div>
  </form></Panel>;
}

/** Adds a line from the purchasing item list. The order keeps its own copy, so later price changes never alter it. */
function SavedItemPicker({ choices, disabled, onPick }: { choices: OrderItemChoice[]; disabled: boolean; onPick: (choice: OrderItemChoice) => void }) {
  const t = useT();
  const [picked, setPicked] = useState("");
  return <span className="inline-picker">
    <label className="compact-field">{t("Saved item")}<select name="saved_item" value={picked} onChange={(event) => setPicked(event.target.value)}>
      <option value="">{t("Choose…")}</option>{choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.code ? `${choice.code} · ` : ""}{choice.name} · {usd(choice.cost_cents)}</option>)}</select></label>
    <Button type="button" size="compact" disabled={disabled || !picked} onClick={() => {
      const choice = choices.find((entry) => String(entry.id) === picked);
      if (choice) { onPick(choice); setPicked(""); }
    }}>{t("Add saved item")}</Button>
  </span>;
}

function Step({ order, operation, label, icon, variant = "secondary", children }: { order: PurchaseOrder; operation: "send" | "receive" | "cancel" | "expense"; label: string; icon?: React.ReactNode; variant?: "primary" | "secondary"; children?: React.ReactNode }) {
  const t = useT();
  const [state, action, pending] = useActionState(changePurchaseOrder.bind(null, order.id, order.revision, operation), {});
  return <form action={action} className="sales-publish">
    {children}
    <Button variant={variant} disabled={pending}>{icon}{pending ? t("Saving…") : label}</Button>
    {state.message && !state.saved && <p role="alert" className="field-error">{t(state.message)}</p>}
  </form>;
}

const when = (iso: string, t: T) => new Date(iso).toLocaleString(intlLocale(t.locale), { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

/** Email the order to the vendor with its private link, and show what the vendor did with it. */
export function OrderEmail({ order }: { order: PurchaseOrder }) {
  const t = useT();
  const [state, action, pending] = useActionState(emailPurchaseOrder.bind(null, order.id, order.revision), {});
  const canSend = order.status === "draft" || order.status === "sent";
  if (!canSend && !order.vendor_link && !order.receipt_confirmed_at) return null;
  return <Panel><h2><Mail size={18} aria-hidden="true" /> {t("Vendor copy")}</h2>
    {order.receipt_confirmed_at ? <p className="notice success" role="status">{order.receipt_confirmed_by ? t("Received by {receipt_confirmed_by}, confirmed {date}.", { receipt_confirmed_by: order.receipt_confirmed_by, date: when(order.receipt_confirmed_at, t) }) : t("Received, confirmed {date}.", { date: when(order.receipt_confirmed_at, t) })}</p>
      : order.last_emailed_at ? <p className="muted">{order.sent_to ? t("Emailed to {sent_to} {date}. Not confirmed yet.", { sent_to: order.sent_to, date: when(order.last_emailed_at, t) }) : t("Emailed {date}. Not confirmed yet.", { date: when(order.last_emailed_at, t) })}</p>
        : <p className="muted">{t("Email the order to the vendor. They get a private link to read it and confirm they received it.")}</p>}
    {order.vendor_link && <CopyLink path={order.vendor_link} label={t("Vendor link")} />}
    {canSend && <details open={!order.last_emailed_at}><summary>{order.last_emailed_at ? t("Email it again") : t("Email to the vendor")}</summary>
      <form action={action} className="form-stack">
        <label className="field">{t("Send to")}<input type="email" name="to" required maxLength={254} defaultValue={order.sent_to ?? order.vendor_email ?? ""} />{state.fields?.to && <small className="field-error">{t(state.fields.to[0])}</small>}</label>
        <label className="field">{t("Message for the vendor (optional)")}<textarea name="message" rows={3} maxLength={2000} defaultValue={order.vendor_message ?? ""} placeholder={t("Delivery instructions, site contact, gate code")} /></label>
        <p className="field-hint">{order.status === "draft" ? t("The vendor sees the order lines, total, dates and this message, never your internal notes. Sending marks the order as ordered.") : t("The vendor sees the order lines, total, dates and this message, never your internal notes.")}</p>
        {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
        <div><Button variant="primary" disabled={pending}><Send size={16} aria-hidden="true" />{pending ? t("Sending…") : t("Send by email")}</Button></div>
      </form></details>}
  </Panel>;
}

export function OrderControls({ order, canRecordExpense }: { order: PurchaseOrder; canRecordExpense: boolean }) {
  const t = useT();
  return <div className="sales-controls">
    {order.status === "draft" && <Step order={order} operation="send" variant="primary" label={t("Mark as ordered")} icon={<Send size={16} aria-hidden="true" />} />}
    {order.status === "sent" && <Step order={order} operation="receive" variant="primary" label={t("Mark as received")} icon={<PackageCheck size={16} aria-hidden="true" />}>
      <label className="compact-field">{t("Received on")}<input type="date" name="received_on" defaultValue={todayInNewYork()} max={todayInNewYork()} /></label>
    </Step>}
    {order.status === "received" && !order.expense && canRecordExpense && <Step order={order} operation="expense" variant="primary" label={t("Record as expense")} icon={<Receipt size={16} aria-hidden="true" />}>
      <label className="checkbox-row"><input type="checkbox" name="billable" /> {t("Billable to the customer")}</label>
    </Step>}
    {order.expense && <Link className={buttonClass()} href={`/admin/expenses/${order.expense.id}`}><Receipt size={16} aria-hidden="true" />{t("View expense")}</Link>}
    {(order.status === "sent" || order.status === "received") && <Link className={buttonClass()} href={`/admin/vendor-bills/new?order=${order.id}`}><ReceiptText size={16} aria-hidden="true" />{t("Add vendor bill")}</Link>}
    {(order.status === "draft" || order.status === "sent") && <Step order={order} operation="cancel" label={t("Cancel order")} />}
    {(order.status === "draft" || order.status === "cancelled") && <DeleteDialog quiet label={t("Delete")} title={t("Delete this order?")} description={t("It moves to Trash. An administrator can restore it.")}
      action={changePurchaseOrder.bind(null, order.id, order.revision, "delete")} />}
  </div>;
}
