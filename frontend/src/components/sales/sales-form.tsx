"use client";
import { useActionState, useRef, useState } from "react";
import { Button, Panel } from "@/components/ui";
import { saveSalesDocument, changeSalesDocument } from "@/lib/sales-actions";
import { DeleteDialog } from "@/components/delete-dialog";
import { type SalesDocument, usd } from "@/lib/sales";

export function SalesForm({ document, customer }: { document?: SalesDocument; customer?: { id: number; name: string } }) {
  const [state, action, pending] = useActionState(saveSalesDocument.bind(null, document?.id ?? null), {});
  const [title, setTitle] = useState(document?.title ?? "");
  const [notes, setNotes] = useState(document?.notes ?? "");
  const [kind, setKind] = useState("estimate");
  const [items, setItems] = useState(() => (document?.items ?? [{ description: "", quantity: 1, unit_cents: 0 }])
    .map((item, id) => ({ id, description: item.description, quantity: String(item.quantity), price: (item.unit_cents / 100).toFixed(2) })));
  const nextId = useRef(items.length);

  return <Panel className="lead-form"><form action={action} className="form-stack">
    {customer && <><p>Customer <strong>{customer.name}</strong></p><input type="hidden" name="customer" value={customer.id} />
      <div className="field"><label htmlFor="kind">Document type</label><select id="kind" name="kind" value={kind} onChange={(event) => setKind(event.target.value)}><option value="estimate">Estimate</option><option value="invoice">Invoice</option></select></div></>}
    {document && <input type="hidden" name="revision" value={document.revision} />}
    <label className="field">Title<input name="title" maxLength={180} required value={title} onChange={(event) => setTitle(event.target.value)} /></label>
    <h2>Line items</h2>
    {items.map((item, index) => <fieldset key={item.id} className="sales-item">
      <legend>Item {index + 1}</legend>
      <label className="field">Description<input name="description" required maxLength={200} value={item.description} onChange={(event) => setItems(items.map((entry) => entry.id === item.id ? { ...entry, description: event.target.value } : entry))} /></label>
      <div className="form-grid">
        <label className="field">Quantity<input type="number" name="quantity" required min="1" max="100000" step="1" value={item.quantity} onChange={(event) => setItems(items.map((entry) => entry.id === item.id ? { ...entry, quantity: event.target.value } : entry))} /></label>
        <label className="field">Unit price (USD)<input name="price" inputMode="decimal" required maxLength={11} value={item.price} onChange={(event) => setItems(items.map((entry) => entry.id === item.id ? { ...entry, price: event.target.value } : entry))} /></label>
      </div>
      {items.length > 1 && <Button type="button" variant="ghost" size="compact" onClick={() => setItems(items.filter((entry) => entry.id !== item.id))}>Remove line item</Button>}
    </fieldset>)}
    <div><Button type="button" size="compact" disabled={items.length >= 40} onClick={() => setItems([...items, { id: nextId.current++, description: "", quantity: "1", price: "0.00" }])}>Add line item</Button></div>
    <p className="sales-estimate" aria-live="polite">Estimated total <strong>{usd(items.reduce((sum, item) => {
      const cents = Math.round(Number(item.price) * 100) * Math.round(Number(item.quantity));
      return Number.isFinite(cents) && cents > 0 ? sum + cents : sum;
    }, 0))}</strong><small>Final totals are calculated when you save.</small></p>
    <label className="field">Customer-visible notes<textarea name="notes" rows={3} maxLength={3000} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save draft"}</Button></div>
  </form></Panel>;
}

export function SalesControls({ document }: { document: SalesDocument }) {
  const operation = document.status === "draft" ? "publish" : "void";
  const [state, action, pending] = useActionState(changeSalesDocument.bind(null, document.id, document.revision, operation), {});
  if (document.status === "void") return null;
  return <div className="sales-controls">
    <form action={action}>
      <Button variant={operation === "publish" ? "primary" : "secondary"} disabled={pending}>
        {pending ? "Saving…" : operation === "publish" ? "Publish to customer portal" : "Void document"}
      </Button>
      {state.message && <p role="alert" className="field-error">{state.message}</p>}
    </form>
    {document.status === "draft" && <DeleteDialog label="Delete draft" title="Delete this draft?"
      description="The draft moves to Trash. You can restore it from the admin workspace."
      action={changeSalesDocument.bind(null, document.id, document.revision, "delete")} quiet />}
  </div>;
}
