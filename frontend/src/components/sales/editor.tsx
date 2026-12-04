"use client";

import Link from "next/link";
import { Plus, X } from "lucide-react";
import { useActionState, useId, useRef, useState } from "react";
import { Button, IconButton, Panel, buttonClass } from "@/components/ui";
import { saveSalesDraft, transitionSalesDocument } from "./actions";
import { kindLabels, money, parseCents, type SalesDocument, type SalesKind } from "./types";
import styles from "./sales.module.css";

type FormLine = { id: number; description: string; quantity: string; price: string };

export function SalesEditor({ draft, customer }: { draft?: SalesDocument; customer?: { id: number; name: string } }) {
  const [state, action, pending] = useActionState(saveSalesDraft.bind(null, draft?.id ?? null, draft?.revision ?? null), {});
  const [title, setTitle] = useState(draft?.title ?? "");
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const [kind, setKind] = useState<SalesKind>("estimate");
  const [lines, setLines] = useState<FormLine[]>(draft?.items.map((item, id) => ({
    id, description: item.description, quantity: String(item.quantity), price: (item.unit_cents / 100).toFixed(2),
  })) ?? [{ id: 0, description: "", quantity: "1", price: "" }]);
  const sequence = useRef(lines.length);
  const prefix = useId();
  function updateLine(id: number, field: Exclude<keyof FormLine, "id">, value: string) {
    setLines(current => current.map(line => line.id === id ? { ...line, [field]: value } : line));
  }
  function error(name: string) {
    const message = state.fields?.[name]?.[0];
    return message && <small className="field-error">{message}</small>;
  }
  const total = lines.reduce((sum, line) => sum + (parseCents(line.price) ?? 0) * (Number(line.quantity) || 0), 0);
  return <Panel className={styles.editor}>
    <form action={action} className="form-stack" aria-busy={pending}>
      {customer && <>
        <p><strong>Customer</strong> {customer.name}</p>
        <input type="hidden" name="customer" value={customer.id} />
        <label className="field">Document type<select name="kind" value={kind} onChange={event => setKind(event.target.value as SalesKind)}>
          {Object.entries(kindLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>{error("kind")}</label>
      </>}
      <label className="field">Title<input name="title" required maxLength={180} value={title} onChange={event => setTitle(event.target.value)} />{error("title")}</label>
      <label className="field">Notes<textarea name="notes" rows={3} maxLength={3000} value={notes} onChange={event => setNotes(event.target.value)} />{error("notes")}</label>
      <h2>Line items</h2>
      {lines.map((line, index) => <fieldset className={styles.line} key={line.id}>
        <legend>Item {index + 1}</legend>
        <label className="field">Description<input name="description" maxLength={200} required value={line.description} onChange={event => updateLine(line.id, "description", event.target.value)} />{error(`items.${index}.description`)}</label>
        <label className="field">Quantity<input name="quantity" type="number" min={1} max={100000} step={1} required value={line.quantity} onChange={event => updateLine(line.id, "quantity", event.target.value)} />{error(`items.${index}.quantity`)}</label>
        <label className="field" htmlFor={`${prefix}-price-${line.id}`}>Unit price (USD)<input id={`${prefix}-price-${line.id}`} name="unit_price" inputMode="decimal" required maxLength={11} value={line.price} onChange={event => updateLine(line.id, "price", event.target.value)} />{error(`items.${index}.unit_cents`)}</label>
        <IconButton type="button" aria-label={`Remove item ${index + 1}`} disabled={pending || lines.length < 2} onClick={() => setLines(lines.filter(candidate => candidate.id !== line.id))}><X size={18} /></IconButton>
      </fieldset>)}
      {error("items")}
      <div className="form-actions">
        <Button type="button" disabled={pending || lines.length >= 40} onClick={() => setLines([...lines, { id: sequence.current++, description: "", quantity: "1", price: "" }])}><Plus size={16} /> Add item</Button>
      </div>
      <p className={styles.total}>Total {money(total)}</p>
      {state.message && <p className="notice error" role="alert">{state.message}</p>}
      <div className="form-actions">
        <Link className={buttonClass()} href={draft ? `/admin/sales/${draft.id}` : "/admin/sales"}>Cancel</Link>
        <Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save draft"}</Button>
      </div>
    </form>
  </Panel>;
}

export function SalesStatusControl({ document }: { document: SalesDocument }) {
  const publishing = document.status === "draft";
  const [state, action, pending] = useActionState(transitionSalesDocument.bind(null, document.id, document.revision, publishing ? "publish" : "void"), {});
  if (document.status === "void") return null;
  return <details>
    <summary>{publishing ? "Publish document" : "Void document"}</summary>
    <form className="form-stack" action={action}>
      <p className={styles.info}>{publishing
        ? "Publishing makes the document visible to this customer account and locks the amount and line items."
        : "Voiding marks this document as cancelled in the customer portal."}</p>
      {state.message && <p className="notice error" role="alert">{state.message}</p>}
      <div><Button type="submit" variant={publishing ? "primary" : "danger"} disabled={pending}>{pending ? "Saving…" : publishing ? "Confirm publish" : "Confirm void"}</Button></div>
    </form>
  </details>;
}
