"use client";
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { Mail, PackageCheck, Plus, Receipt, ReceiptText, Send, X } from "lucide-react";
import { Button, IconButton, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { changePurchaseOrder, emailPurchaseOrder, savePurchaseOrder } from "@/lib/purchasing-actions";
import { CopyLink } from "@/components/purchasing/vendor-contract-forms";
import { vendorTypeLabels, type OrderItemChoice, type OrderOptions, type PurchaseOrder } from "@/lib/purchasing";
import { parseCents, todayInNewYork, usd } from "@/lib/sales";

type Line = { id: number; description: string; quantity: string; price: string };

export function OrderForm({ order, options, vendor }: { order?: PurchaseOrder; options: OrderOptions; vendor?: number | null }) {
  const [state, action, pending] = useActionState(savePurchaseOrder.bind(null, order?.id ?? null), {});
  const [items, setItems] = useState<Line[]>(() => (order?.items ?? [{ description: "", quantity: 1, unit_cents: 0 }])
    .map((item, id) => ({ id, description: item.description, quantity: String(item.quantity), price: item.unit_cents ? (item.unit_cents / 100).toFixed(2) : "" })));
  const nextId = useRef(items.length);
  const update = (id: number, change: Partial<Line>) => setItems(items.map((entry) => entry.id === id ? { ...entry, ...change } : entry));
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  const total = items.reduce((sum, item) => sum + (parseCents(item.price) ?? 0) * (Math.round(Number(item.quantity)) || 0), 0);
  const vendors = order?.vendor && !options.vendors.some((entry) => entry.id === order.vendor!.id) ? [order.vendor, ...options.vendors] : options.vendors;
  return <Panel className="lead-form sales-editor"><form action={action} className="form-stack">
    {order && <input type="hidden" name="revision" value={order.revision} />}
    <div className="form-grid">
      <label className="field">Subcontractor or supplier<select name="vendor" required defaultValue={order?.vendor?.id ?? vendor ?? ""}>
        <option value="" disabled>Choose…</option>
        {vendors.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} ({vendorTypeLabels[entry.type]})</option>)}</select>{error("vendor_id")}</label>
      <label className="field">Project<select name="project" defaultValue={order?.project?.id ?? ""}>
        <option value="">No project</option>{options.projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>{error("project_id")}</label>
    </div>
    <label className="field">What is it for?<input name="title" required maxLength={180} defaultValue={order?.title} placeholder="Shingles for the Harbor roof" />{error("title")}</label>
    <div className="form-grid">
      <label className="field">Order date<input type="date" name="ordered_on" defaultValue={order?.ordered_on ?? todayInNewYork()} /></label>
      <label className="field">Expected by<input type="date" name="expected_on" defaultValue={order?.expected_on ?? ""} />{error("expected_on")}</label>
    </div>
    <h2>Line items</h2>
    <div className="sales-lines">
      {items.map((item, index) => <fieldset key={item.id} className="sales-item">
        <legend className="visually-hidden">Item {index + 1}</legend>
        <label className="field sales-desc">Description<input name="description" required maxLength={200} value={item.description} onChange={(event) => update(item.id, { description: event.target.value })} placeholder="Material or work" /></label>
        <label className="field">Qty<input type="number" name="quantity" required min="1" max="100000" step="1" value={item.quantity} onChange={(event) => update(item.id, { quantity: event.target.value })} /></label>
        <label className="field">Unit price<span className="money-input"><span aria-hidden="true">$</span><input name="price" inputMode="decimal" required maxLength={12} value={item.price} placeholder="0.00" onChange={(event) => update(item.id, { price: event.target.value })} /></span></label>
        <p className="sales-line-amount" aria-label={`Item ${index + 1} amount`}>{usd((parseCents(item.price) ?? 0) * (Math.round(Number(item.quantity)) || 0))}</p>
        <IconButton type="button" aria-label={`Remove item ${index + 1}`} disabled={items.length < 2} onClick={() => setItems(items.filter((entry) => entry.id !== item.id))}><X size={16} /></IconButton>
      </fieldset>)}
    </div>
    <div className="order-line-actions">
      <Button type="button" size="compact" disabled={items.length >= 60} onClick={() => setItems([...items, { id: nextId.current++, description: "", quantity: "1", price: "" }])}><Plus size={15} aria-hidden="true" />Add line item</Button>
      {(options.items ?? []).length > 0 && <SavedItemPicker choices={options.items!} disabled={items.length >= 60} onPick={(choice) => {
        const line = { id: nextId.current++, description: [choice.name, choice.unit && `(per ${choice.unit})`].filter(Boolean).join(" ").slice(0, 200), quantity: "1", price: (choice.cost_cents / 100).toFixed(2) };
        const blank = items.length === 1 && !items[0].description && !items[0].price;
        setItems(blank ? [line] : [...items, line]);
      }} />}
    </div>
    <p className="order-total">Total <strong>{usd(total)}</strong></p>
    <label className="field">Notes for the vendor or your team<textarea name="notes" rows={3} maxLength={3000} defaultValue={order?.notes ?? ""} /></label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="form-actions">
      {!order && <Link className={buttonClass()} href="/admin/purchase-orders">Cancel</Link>}
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : order ? "Save draft" : "Create draft"}</Button>
    </div>
  </form></Panel>;
}

/** Adds a line from the purchasing item list. The order keeps its own copy, so later price changes never alter it. */
function SavedItemPicker({ choices, disabled, onPick }: { choices: OrderItemChoice[]; disabled: boolean; onPick: (choice: OrderItemChoice) => void }) {
  const [picked, setPicked] = useState("");
  return <span className="inline-picker">
    <label className="compact-field">Saved item<select name="saved_item" value={picked} onChange={(event) => setPicked(event.target.value)}>
      <option value="">Choose…</option>{choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.code ? `${choice.code} · ` : ""}{choice.name} · {usd(choice.cost_cents)}</option>)}</select></label>
    <Button type="button" size="compact" disabled={disabled || !picked} onClick={() => {
      const choice = choices.find((entry) => String(entry.id) === picked);
      if (choice) { onPick(choice); setPicked(""); }
    }}>Add saved item</Button>
  </span>;
}

function Step({ order, operation, label, icon, variant = "secondary", children }: { order: PurchaseOrder; operation: "send" | "receive" | "cancel" | "expense"; label: string; icon?: React.ReactNode; variant?: "primary" | "secondary"; children?: React.ReactNode }) {
  const [state, action, pending] = useActionState(changePurchaseOrder.bind(null, order.id, order.revision, operation), {});
  return <form action={action} className="sales-publish">
    {children}
    <Button variant={variant} disabled={pending}>{icon}{pending ? "Saving…" : label}</Button>
    {state.message && !state.saved && <p role="alert" className="field-error">{state.message}</p>}
  </form>;
}

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });

/** Email the order to the vendor with its private link, and show what the vendor did with it. */
export function OrderEmail({ order }: { order: PurchaseOrder }) {
  const [state, action, pending] = useActionState(emailPurchaseOrder.bind(null, order.id, order.revision), {});
  const canSend = order.status === "draft" || order.status === "sent";
  if (!canSend && !order.vendor_link && !order.receipt_confirmed_at) return null;
  return <Panel><h2><Mail size={18} aria-hidden="true" /> Vendor copy</h2>
    {order.receipt_confirmed_at ? <p className="notice success" role="status">Received{order.receipt_confirmed_by ? ` by ${order.receipt_confirmed_by}` : ""}, confirmed {when(order.receipt_confirmed_at)}.</p>
      : order.last_emailed_at ? <p className="muted">Emailed{order.sent_to ? ` to ${order.sent_to}` : ""} {when(order.last_emailed_at)}. Not confirmed yet.</p>
        : <p className="muted">Email the order to the vendor. They get a private link to read it and confirm they received it.</p>}
    {order.vendor_link && <CopyLink path={order.vendor_link} label="Vendor link" />}
    {canSend && <details open={!order.last_emailed_at}><summary>{order.last_emailed_at ? "Email it again" : "Email to the vendor"}</summary>
      <form action={action} className="form-stack">
        <label className="field">Send to<input type="email" name="to" required maxLength={254} defaultValue={order.sent_to ?? order.vendor_email ?? ""} />{state.fields?.to && <small className="field-error">{state.fields.to[0]}</small>}</label>
        <label className="field">Message for the vendor (optional)<textarea name="message" rows={3} maxLength={2000} defaultValue={order.vendor_message ?? ""} placeholder="Delivery instructions, site contact, gate code" /></label>
        <p className="field-hint">The vendor sees the order lines, total, dates and this message, never your internal notes.{order.status === "draft" ? " Sending marks the order as ordered." : ""}</p>
        {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
        <div><Button variant="primary" disabled={pending}><Send size={16} aria-hidden="true" />{pending ? "Sending…" : "Send by email"}</Button></div>
      </form></details>}
  </Panel>;
}

export function OrderControls({ order, canRecordExpense }: { order: PurchaseOrder; canRecordExpense: boolean }) {
  return <div className="sales-controls">
    {order.status === "draft" && <Step order={order} operation="send" variant="primary" label="Mark as ordered" icon={<Send size={16} aria-hidden="true" />} />}
    {order.status === "sent" && <Step order={order} operation="receive" variant="primary" label="Mark as received" icon={<PackageCheck size={16} aria-hidden="true" />}>
      <label className="compact-field">Received on<input type="date" name="received_on" defaultValue={todayInNewYork()} max={todayInNewYork()} /></label>
    </Step>}
    {order.status === "received" && !order.expense && canRecordExpense && <Step order={order} operation="expense" variant="primary" label="Record as expense" icon={<Receipt size={16} aria-hidden="true" />}>
      <label className="checkbox-row"><input type="checkbox" name="billable" /> Billable to the customer</label>
    </Step>}
    {order.expense && <Link className={buttonClass()} href={`/admin/expenses/${order.expense.id}`}><Receipt size={16} aria-hidden="true" />View expense</Link>}
    {(order.status === "sent" || order.status === "received") && <Link className={buttonClass()} href={`/admin/vendor-bills/new?order=${order.id}`}><ReceiptText size={16} aria-hidden="true" />Add vendor bill</Link>}
    {(order.status === "draft" || order.status === "sent") && <Step order={order} operation="cancel" label="Cancel order" />}
    {(order.status === "draft" || order.status === "cancelled") && <DeleteDialog quiet label="Delete" title="Delete this order?" description="It moves to Trash. An administrator can restore it."
      action={changePurchaseOrder.bind(null, order.id, order.revision, "delete")} />}
  </div>;
}
