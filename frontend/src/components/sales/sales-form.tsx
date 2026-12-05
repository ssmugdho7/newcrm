"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import { ArrowRightLeft, Mail, Plus, Repeat, X } from "lucide-react";
import { Button, IconButton, Panel } from "@/components/ui";
import { changeSalesDocument, convertEstimate, emailSalesDocument, saveSalesDocument, stopRecurring, type SalesState } from "@/lib/sales-actions";
import { DeleteDialog } from "@/components/delete-dialog";
import { formatDay, parseCents, previewTotals, recurrenceLabels, salesLabels, todayInNewYork, usd, type SalesDocument, type SalesKind } from "@/lib/sales";

type Line = { id: number; description: string; quantity: string; price: string };

export function SalesForm({ document, customer }: { document?: SalesDocument; customer?: { id: number; name: string } }) {
  const [state, action, pending] = useActionState(saveSalesDocument.bind(null, document?.id ?? null), {});
  const [title, setTitle] = useState(document?.title ?? "");
  const [notes, setNotes] = useState(document?.notes ?? "");
  const [kind, setKind] = useState<SalesKind>(document?.kind ?? "estimate");
  const [issueDate, setIssueDate] = useState(document?.issue_date ?? todayInNewYork());
  const [dueDate, setDueDate] = useState(document?.due_date ?? "");
  const [discount, setDiscount] = useState(document?.discount_cents ? (document.discount_cents / 100).toFixed(2) : "");
  const [taxRate, setTaxRate] = useState(document?.tax_basis_points ? String(document.tax_basis_points / 100) : "");
  const [recurrence, setRecurrence] = useState(document?.recurrence ?? "");
  const [endsOn, setEndsOn] = useState(document?.recurrence_ends_on ?? "");
  const [items, setItems] = useState<Line[]>(() => (document?.items ?? [{ description: "", quantity: 1, unit_cents: 0 }])
    .map((item, id) => ({ id, description: item.description, quantity: String(item.quantity), price: item.unit_cents ? (item.unit_cents / 100).toFixed(2) : "" })));
  const nextId = useRef(items.length);
  const update = (id: number, change: Partial<Line>) => setItems(items.map((entry) => entry.id === id ? { ...entry, ...change } : entry));
  const fieldError = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  const totals = previewTotals(items.map((item) => ({ quantity: Math.round(Number(item.quantity)) || 0, unit_cents: parseCents(item.price) ?? 0 })),
    parseCents(discount) ?? 0, Math.round((Number(taxRate) || 0) * 100));
  const setTerms = (days: number) => {
    const base = new Date(`${issueDate || todayInNewYork()}T00:00:00Z`);
    base.setUTCDate(base.getUTCDate() + days);
    setDueDate(base.toISOString().slice(0, 10));
  };

  return <Panel className="lead-form sales-editor"><form action={action} className="form-stack">
    {customer && <><p className="sales-editor-customer">Customer <strong>{customer.name}</strong></p><input type="hidden" name="customer" value={customer.id} />
      <fieldset className="segmented-choice"><legend>Document type</legend>
        {(["estimate", "invoice", "credit_note"] as const).map((value) => <label key={value} className={kind === value ? "selected" : ""}>
          <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => setKind(value)} />{salesLabels[value]}</label>)}
      </fieldset></>}
    {document && <input type="hidden" name="revision" value={document.revision} />}
    <label className="field">Title<input name="title" maxLength={180} required value={title} onChange={(event) => setTitle(event.target.value)} placeholder={kind === "invoice" ? "Kitchen remodel, final payment" : kind === "credit_note" ? "Credit for delayed start" : "Kitchen remodel estimate"} /></label>
    <div className="form-grid sales-dates">
      <label className="field">Issue date<input type="date" name="issue_date" value={issueDate} onChange={(event) => setIssueDate(event.target.value)} /></label>
      {kind !== "credit_note" && <div className="field">
        <label htmlFor="due_date">{kind === "invoice" ? "Due date" : "Valid until"}</label>
        <input id="due_date" type="date" name="due_date" value={dueDate} min={issueDate || undefined} onChange={(event) => setDueDate(event.target.value)} />
        <span className="chip-row" aria-label="Quick terms">{(kind === "invoice" ? [["Due on receipt", 0], ["Net 15", 15], ["Net 30", 30]] as const : [["15 days", 15], ["30 days", 30], ["60 days", 60]] as const).map(([label, days]) =>
          <button type="button" className="chip" key={label} onClick={() => setTerms(days)}>{label}</button>)}</span>
        {fieldError("due_date")}
      </div>}
    </div>
    <h2>Line items</h2>
    <div className="sales-lines">
      {items.map((item, index) => <fieldset key={item.id} className="sales-item">
        <legend className="visually-hidden">Item {index + 1}</legend>
        <label className="field sales-desc">Description<input name="description" required maxLength={200} value={item.description} onChange={(event) => update(item.id, { description: event.target.value })} placeholder="What's included" /></label>
        <label className="field">Qty<input type="number" name="quantity" required min="1" max="100000" step="1" value={item.quantity} onChange={(event) => update(item.id, { quantity: event.target.value })} /></label>
        <label className="field">Unit price<span className="money-input"><span aria-hidden="true">$</span><input name="price" inputMode="decimal" required maxLength={12} value={item.price} placeholder="0.00" onChange={(event) => update(item.id, { price: event.target.value })} /></span></label>
        <p className="sales-line-amount" aria-label={`Item ${index + 1} amount`}>{usd((parseCents(item.price) ?? 0) * (Math.round(Number(item.quantity)) || 0))}</p>
        <IconButton type="button" aria-label={`Remove item ${index + 1}`} disabled={items.length < 2} onClick={() => setItems(items.filter((entry) => entry.id !== item.id))}><X size={16} /></IconButton>
      </fieldset>)}
    </div>
    <div><Button type="button" size="compact" disabled={items.length >= 40} onClick={() => setItems([...items, { id: nextId.current++, description: "", quantity: "1", price: "" }])}><Plus size={15} aria-hidden="true" />Add line item</Button></div>
    <div className="sales-summary-grid">
      <div className="form-stack">
        <div className="form-grid">
          <label className="field">Discount<span className="money-input"><span aria-hidden="true">$</span><input name="discount" inputMode="decimal" maxLength={12} placeholder="0.00" value={discount} onChange={(event) => setDiscount(event.target.value)} /></span>{fieldError("discount_cents")}</label>
          <label className="field">Tax rate<span className="money-input suffix"><input name="tax_rate" inputMode="decimal" maxLength={5} placeholder="0" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} /><span aria-hidden="true">%</span></span>{fieldError("tax_basis_points")}</label>
        </div>
        {kind === "invoice" && <fieldset className="recurring-box">
          <legend><Repeat size={15} aria-hidden="true" /> Repeat this invoice</legend>
          <div className="form-grid">
            <label className="field">How often<select name="recurrence" value={recurrence} onChange={(event) => setRecurrence(event.target.value)}>
              <option value="">Doesn&apos;t repeat</option>{Object.entries(recurrenceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            {recurrence && <label className="field">Stop after (optional)<input type="date" name="recurrence_ends_on" value={endsOn} min={issueDate || undefined} onChange={(event) => setEndsOn(event.target.value)} /></label>}
          </div>
          {recurrence && <small className="field-hint">Once published, a new draft is created on each date for you to review and publish.</small>}
        </fieldset>}
      </div>
      <dl className="sales-totals" aria-live="polite">
        <div><dt>Subtotal</dt><dd>{usd(totals.subtotal)}</dd></div>
        {totals.discount > 0 && <div><dt>Discount</dt><dd>−{usd(totals.discount)}</dd></div>}
        {totals.tax > 0 && <div><dt>Tax ({Number(taxRate)}%)</dt><dd>{usd(totals.tax)}</dd></div>}
        <div className="grand"><dt>Total</dt><dd>{usd(totals.total)}</dd></div>
      </dl>
    </div>
    <label className="field">Customer-visible notes<textarea name="notes" rows={3} maxLength={3000} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Payment instructions, scope notes or terms" /></label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save draft"}</Button></div>
  </form></Panel>;
}

export function SalesControls({ document }: { document: SalesDocument }) {
  const operation = document.status === "draft" ? "publish" : "void";
  const [state, action, pending] = useActionState(changeSalesDocument.bind(null, document.id, document.revision, operation), {});
  const [other, setOther] = useState<SalesState>({});
  const [busy, start] = useTransition();
  const canVoid = document.status === "published" && document.paid_cents === 0;
  return <div className="sales-controls">
    {(document.status === "draft" || canVoid) && <form action={action} className="sales-publish">
      {operation === "publish" && <label className="checkbox-row"><input type="checkbox" name="notify" defaultChecked /> Email it to the customer</label>}
      <Button variant={operation === "publish" ? "primary" : "secondary"} disabled={pending}>
        {pending ? "Saving…" : operation === "publish" ? "Publish to customer portal" : "Void document"}
      </Button>
    </form>}
    {document.status === "published" &&
      <Button disabled={busy} onClick={() => start(async () => setOther(await emailSalesDocument(document.id)))}><Mail size={16} aria-hidden="true" />{busy ? "Sending…" : "Email to customer"}</Button>}
    {document.kind === "estimate" && document.status === "published" && !document.converted_invoice &&
      <Button variant="primary" disabled={busy} onClick={() => start(async () => setOther(await convertEstimate(document.id)))}><ArrowRightLeft size={16} aria-hidden="true" />{busy ? "Converting…" : "Convert to invoice"}</Button>}
    {document.recurrence && document.status === "published" &&
      <Button disabled={busy} onClick={() => start(async () => setOther(await stopRecurring(document.id, document.revision)))}><Repeat size={16} aria-hidden="true" />Stop repeating</Button>}
    {document.status === "draft" && <DeleteDialog label="Delete draft" title="Delete this draft?"
      description="The draft moves to Trash. You can restore it from the admin workspace."
      action={changeSalesDocument.bind(null, document.id, document.revision, "delete")} quiet />}
    {state.message && !state.saved && <p role="alert" className="field-error">{state.message}</p>}
    {other.message && <p role={other.saved ? "status" : "alert"} className={other.saved ? "field-hint" : "field-error"}>{other.message}</p>}
    {document.status === "published" && document.paid_cents > 0 && <p className="field-hint">Remove its payments before voiding this invoice.</p>}
    {document.recurrence && document.next_recurs_on && <p className="field-hint">Next draft on {formatDay(document.next_recurs_on)}.</p>}
  </div>;
}
