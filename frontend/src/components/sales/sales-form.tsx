"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowRightLeft, ArrowUp, BookmarkPlus, CalendarRange, Mail, Plus, Repeat, X } from "lucide-react";
import { saveLineToPriceList } from "@/lib/price-list-actions";
import { Button, IconButton, Panel } from "@/components/ui";
import { changeSalesDocument, convertEstimate, emailSalesDocument, saveSalesDocument, stopRecurring, type SalesState } from "@/lib/sales-actions";
import { DeleteDialog } from "@/components/delete-dialog";
import { lineDescription } from "@/lib/price-list";
import { PriceListPicker } from "./price-list-picker";
import { CalculatorButton } from "@/components/calculators/calculators";
import { formatDay, formatQuantity, formatRate, instalmentAmounts, lineCents, parseCents, parseSignedCents, previewTotals, recurrenceLabels, salesLabels, schedulePresets, taxLabel, todayInNewYork, usd, type LineTax, type SalesDocument, type SalesKind, type TaxRate } from "@/lib/sales";

type Line = { id: number; description: string; quantity: string; price: string; taxes: LineTax[] };
const taxKey = (tax: LineTax) => `${tax.name}|${tax.rate_milli}`;
type Step = { id: number; label: string; type: "percent" | "amount"; percent: string; days: string };

/** Splits the total into instalments: fixed amounts (a down payment) first, then percentages of what is left. */
function ScheduleEditor({ document, total, error }: { document?: SalesDocument; total: number; error?: string }) {
  const [split, setSplit] = useState(Boolean(document?.schedule?.length));
  const nextId = useRef(100);
  const [steps, setSteps] = useState<Step[]>(() => document?.schedule?.length
    ? document.schedule.map((step, id) => step.fixed_cents
      ? { id, label: step.label, type: "amount" as const, percent: (step.fixed_cents / 100).toFixed(2), days: step.due_days === null ? "" : String(step.due_days) }
      : { id, label: step.label, type: "percent" as const, percent: String((step.percent_bp ?? 0) / 100), days: step.due_days === null ? "" : String(step.due_days) })
    : schedulePresets[0].steps.map((step, id) => ({ id, ...step, type: step.type ?? "percent" })));
  const parsed = steps.map((step) => ({ type: step.type, cents: step.type === "amount" ? parseCents(step.percent) ?? 0 : 0, percent: step.type === "percent" ? Number(step.percent) || 0 : 0 }));
  const amounts = instalmentAmounts(parsed, total);
  const fixed = parsed.reduce((sum, step) => sum + step.cents, 0);
  const percentSum = parsed.reduce((sum, step) => sum + step.percent, 0);
  const hasPercent = parsed.some((step) => step.type === "percent");
  const ok = hasPercent ? Math.abs(percentSum - 100) < 0.005 && fixed <= total : fixed === total;
  const hint = hasPercent
    ? `${fixed > 0 ? `Fixed amounts: ${usd(fixed)}. Percentages share the remaining ${usd(Math.max(total - fixed, 0))} and ` : "Percentages "}add up to ${Math.round(percentSum * 100) / 100}%${ok ? "." : fixed > total ? ". The fixed amounts are more than the total." : ". They need to add up to 100%."}`
    : `Fixed amounts add up to ${usd(fixed)}${ok ? "." : ` of ${usd(total)}. They need to add up to the total.`}`;
  const change = (id: number, update: Partial<Step>) => setSteps(steps.map((step) => step.id === id ? { ...step, ...update } : step));
  return <fieldset className="recurring-box schedule-box">
    <legend><CalendarRange size={15} aria-hidden="true" /> Payment schedule</legend>
    <label className="checkbox-row"><input type="checkbox" name="split" checked={split} onChange={(event) => setSplit(event.target.checked)} /> Split into instalments (down payment, progress, balance)</label>
    {split && <>
      <span className="chip-row" aria-label="Common schedules">{schedulePresets.map((preset) => <button type="button" className="chip" key={preset.label}
        onClick={() => setSteps(preset.steps.map((step) => ({ id: nextId.current++, ...step, type: step.type ?? "percent" })))}>{preset.label}</button>)}</span>
      {steps.map((step, index) => <fieldset className="schedule-step" key={step.id}>
        <legend className="visually-hidden">Instalment {index + 1}</legend>
        <label className="field">Instalment<input name="schedule_label" required maxLength={60} value={step.label} onChange={(event) => change(step.id, { label: event.target.value })} /></label>
        <div className="field">
          <label htmlFor={`schedule-share-${step.id}`}>{step.type === "amount" ? "Amount" : "Share of the rest"}</label>
          <span className="discount-input">
            <select name="schedule_type" aria-label={`Instalment ${index + 1} type`} value={step.type} onChange={(event) => change(step.id, { type: event.target.value === "amount" ? "amount" : "percent", percent: "" })}>
              <option value="percent">%</option><option value="amount">$ fixed</option></select>
            <span className={step.type === "percent" ? "money-input suffix" : "money-input"}>{step.type === "amount" && <span aria-hidden="true">$</span>}
              <input id={`schedule-share-${step.id}`} name="schedule_percent" inputMode="decimal" required maxLength={12} placeholder={step.type === "amount" ? "0.00" : "0"} value={step.percent} onChange={(event) => change(step.id, { percent: event.target.value })} />
              {step.type === "percent" && <span aria-hidden="true">%</span>}</span>
          </span>
        </div>
        <label className="field">Due (days after issue)<input name="schedule_days" inputMode="numeric" maxLength={4} placeholder="No date" value={step.days} onChange={(event) => change(step.id, { days: event.target.value })} /></label>
        <p className="sales-line-amount" aria-label={`Instalment ${index + 1} amount`}>{usd(amounts[index] ?? 0)}{step.days === "0" && <small> due today</small>}</p>
        <IconButton type="button" aria-label={`Remove instalment ${index + 1}`} disabled={steps.length < 3} onClick={() => setSteps(steps.filter((entry) => entry.id !== step.id))}><X size={16} /></IconButton>
      </fieldset>)}
      <div><Button type="button" size="compact" disabled={steps.length >= 12} onClick={() => setSteps([...steps, { id: nextId.current++, label: "", type: "percent", percent: "", days: "" }])}><Plus size={15} aria-hidden="true" />Add instalment</Button></div>
      <small className={ok ? "field-hint" : "field-error"} role="status">{hint} Use 0 days for an amount due on the issue date, and leave days blank for a stage with no date, like completion.</small>
      {error && <small className="field-error">{error}</small>}
    </>}
  </fieldset>;
}

export function SalesForm({ document, customer, taxes = [] }: { document?: SalesDocument; customer?: { id: number; name: string }; taxes?: TaxRate[] }) {
  const [state, action, pending] = useActionState(saveSalesDocument.bind(null, document?.id ?? null), {});
  const [title, setTitle] = useState(document?.title ?? "");
  const [notes, setNotes] = useState(document?.notes ?? "");
  const [kind, setKind] = useState<SalesKind>(document?.kind ?? "estimate");
  const [issueDate, setIssueDate] = useState(document?.issue_date ?? todayInNewYork());
  const [dueDate, setDueDate] = useState(document?.due_date ?? "");
  // A discount is a fixed amount or a percentage of the subtotal (worked out again when lines change).
  const [discountType, setDiscountType] = useState<"amount" | "percent">(document?.discount_percent_bp ? "percent" : "amount");
  const [adjustment, setAdjustment] = useState(document?.adjustment_cents ? (document.adjustment_cents / 100).toFixed(2) : "");
  const [discount, setDiscount] = useState(document?.discount_percent_bp ? String(document.discount_percent_bp / 100) : document?.discount_cents ? (document.discount_cents / 100).toFixed(2) : "");
  const [lineNote, setLineNote] = useState<{ id: number; saved?: boolean; message?: string } | null>(null);
  const [saving, startSaving] = useTransition();
  const [taxRate, setTaxRate] = useState(document?.tax_basis_points ? String(document.tax_basis_points / 100) : "");
  const [recurrence, setRecurrence] = useState(document?.recurrence ?? "");
  const [endsOn, setEndsOn] = useState(document?.recurrence_ends_on ?? "");
  const [items, setItems] = useState<Line[]>(() => (document?.items ?? [{ description: "", quantity: 1, unit_cents: 0 }])
    .map((item, id) => ({ id, description: item.description, quantity: formatQuantity(item.quantity), price: item.unit_cents ? (item.unit_cents / 100).toFixed(2) : "", taxes: item.taxes ?? [] })));
  // Taxes staff can pick: the active list, plus any already on this document's lines.
  const choices = [...new Map([...taxes.filter((tax) => !tax.archived), ...items.flatMap((item) => item.taxes)].map((tax) => [taxKey(tax), { name: tax.name, rate_milli: tax.rate_milli }])).values()];
  const lineTaxes = items.some((item) => item.taxes.length > 0);
  const toggleTax = (line: Line, tax: LineTax) => update(line.id, { taxes: line.taxes.some((entry) => taxKey(entry) === taxKey(tax)) ? line.taxes.filter((entry) => taxKey(entry) !== taxKey(tax)) : [...line.taxes, tax].slice(0, 3) });
  const nextId = useRef(items.length);
  const update = (id: number, change: Partial<Line>) => setItems(items.map((entry) => entry.id === id ? { ...entry, ...change } : entry));
  const blank = (): Line => ({ id: nextId.current++, description: "", quantity: "1", price: "", taxes: [] });
  const insertAfter = (index: number) => setItems((current) => [...current.slice(0, index + 1), blank(), ...current.slice(index + 1)].slice(0, 40));
  const move = (index: number, by: -1 | 1) => setItems((current) => {
    const next = [...current];
    const [line] = next.splice(index, 1);
    next.splice(index + by, 0, line);
    return next;
  });
  const saveLine = (line: Line) => startSaving(async () => setLineNote({ id: line.id, ...(await saveLineToPriceList(line.description, line.price)) }));
  const fieldError = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  const lines = items.map((item) => ({ quantity: Number(item.quantity) || 0, unit_cents: parseCents(item.price) ?? 0, taxes: item.taxes }));
  const discountCents = discountType === "percent"
    ? Math.floor((previewTotals(lines, 0, 0).subtotal * Math.round((Number(discount) || 0) * 100) + 5000) / 10000)
    : parseCents(discount) ?? 0;
  const totals = previewTotals(lines, discountCents, lineTaxes ? 0 : Math.round((Number(taxRate) || 0) * 100), parseSignedCents(adjustment) ?? 0);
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
    <div className="sales-lines-head"><h2>Line items</h2>
      <Button type="button" size="compact" disabled={items.length >= 40} onClick={() => setItems([blank(), ...items])}><Plus size={15} aria-hidden="true" />Add line at top</Button></div>
    <div className="sales-lines">
      {items.map((item, index) => <fieldset key={item.id} className="sales-item">
        <legend className="visually-hidden">Item {index + 1}</legend>
        <label className="field sales-desc">Description<input name="description" required maxLength={200} value={item.description} onChange={(event) => update(item.id, { description: event.target.value })} placeholder="What's included" /></label>
        <label className="field">Qty<input type="number" name="quantity" required min="0.01" max="100000" step="0.01" inputMode="decimal" value={item.quantity} onChange={(event) => update(item.id, { quantity: event.target.value })} /></label>
        <label className="field">Unit price<span className="money-input"><span aria-hidden="true">$</span><input name="price" inputMode="decimal" required maxLength={12} value={item.price} placeholder="0.00" onChange={(event) => update(item.id, { price: event.target.value })} /></span></label>
        <p className="sales-line-amount" aria-label={`Item ${index + 1} amount`}>{usd(lineCents(Number(item.quantity) || 0, parseCents(item.price) ?? 0))}</p>
        <IconButton type="button" aria-label={`Remove item ${index + 1}`} disabled={items.length < 2} onClick={() => setItems(items.filter((entry) => entry.id !== item.id))}><X size={16} /></IconButton>
        <input type="hidden" name="line_taxes" value={JSON.stringify(item.taxes)} />
        <div className="sales-item-tools">
          <span className="line-tools">
            <IconButton type="button" aria-label={`Move item ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp size={15} /></IconButton>
            <IconButton type="button" aria-label={`Move item ${index + 1} down`} disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown size={15} /></IconButton>
          </span>
          <Button type="button" size="compact" variant="ghost" disabled={items.length >= 40} onClick={() => insertAfter(index)}><Plus size={14} aria-hidden="true" />Insert line below</Button>
          <Button type="button" size="compact" variant="ghost" disabled={saving || !item.description.trim() || parseCents(item.price) === null} onClick={() => saveLine(item)}><BookmarkPlus size={14} aria-hidden="true" />Save to price list</Button>
          {lineNote?.id === item.id && lineNote.message && <small role={lineNote.saved ? "status" : "alert"} className={lineNote.saved ? "field-hint" : "field-error"}>{lineNote.message}</small>}
        </div>
        {choices.length > 0 && <fieldset className="sales-item-taxes"><legend>Taxes on item {index + 1}</legend>
          {choices.map((tax) => <label key={taxKey(tax)} className="checkbox-row"><input type="checkbox" checked={item.taxes.some((entry) => taxKey(entry) === taxKey(tax))}
            disabled={item.taxes.length >= 3 && !item.taxes.some((entry) => taxKey(entry) === taxKey(tax))} onChange={() => toggleTax(item, tax)} /> {taxLabel(tax)}</label>)}
        </fieldset>}
      </fieldset>)}
    </div>
    <div className="sales-line-actions"><Button type="button" size="compact" disabled={items.length >= 40} onClick={() => setItems([...items, blank()])}><Plus size={15} aria-hidden="true" />Add line at bottom</Button>
      <PriceListPicker room={40 - items.filter((item) => item.description.trim() || item.price.trim()).length} onAdd={(entry) => setItems((current) => {
        const line = { id: nextId.current++, description: lineDescription(entry), quantity: "1", price: (entry.rate_cents / 100).toFixed(2), taxes: [] };
        // A blank first line is replaced rather than left empty above the new one.
        const kept = current.filter((item) => item.description.trim() || item.price.trim());
        return [...kept, line].slice(0, 40);
      })} />
      <CalculatorButton disabled={items.filter((item) => item.description.trim() || item.price.trim()).length >= 40} onUse={(calculated) => setItems((current) => {
        const line = { id: nextId.current++, description: calculated.description.slice(0, 200), quantity: String(calculated.quantity), price: "", taxes: [] };
        const kept = current.filter((item) => item.description.trim() || item.price.trim());
        return [...kept, line].slice(0, 40);
      })} /></div>
    <div className="sales-summary-grid">
      <div className="form-stack">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="discount">Discount</label>
            <span className="discount-input">
              <select name="discount_type" aria-label="Discount type" value={discountType} onChange={(event) => { setDiscountType(event.target.value === "percent" ? "percent" : "amount"); setDiscount(""); }}>
                <option value="amount">$ amount</option><option value="percent">% of subtotal</option></select>
              <span className={discountType === "percent" ? "money-input suffix" : "money-input"}>{discountType === "amount" && <span aria-hidden="true">$</span>}
                <input id="discount" name="discount" inputMode="decimal" maxLength={12} placeholder={discountType === "percent" ? "0" : "0.00"} value={discount} onChange={(event) => setDiscount(event.target.value)} />
                {discountType === "percent" && <span aria-hidden="true">%</span>}</span>
            </span>
            {fieldError("discount_cents")}{fieldError("discount_percent_bp")}
          </div>
          {lineTaxes ? <p className="field-hint">Taxes come from the items. Clear them to use one rate for the whole document.</p>
            : <label className="field">Tax rate (whole document)<span className="money-input suffix"><input name="tax_rate" inputMode="decimal" maxLength={5} placeholder="0" value={taxRate} onChange={(event) => setTaxRate(event.target.value)} /><span aria-hidden="true">%</span></span>{fieldError("tax_basis_points")}</label>}
          <label className="field">Adjustment (optional)<span className="money-input"><span aria-hidden="true">$</span><input name="adjustment" inputMode="decimal" maxLength={14} placeholder="0.00" value={adjustment} onChange={(event) => setAdjustment(event.target.value)} aria-describedby="adjustment-hint" /></span>
            <small className="field-hint" id="adjustment-hint">Added after tax. Use a minus sign to take an amount off, like −25.</small>{fieldError("adjustment_cents")}</label>
        </div>
        {kind !== "credit_note" && <ScheduleEditor document={document} total={totals.total} error={state.fields?.schedule?.[0]} />}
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
        {totals.discount > 0 && <div><dt>Discount{discountType === "percent" && ` (${Number(discount)}%)`}</dt><dd>−{usd(totals.discount)}</dd></div>}
        {lineTaxes ? totals.taxes.map((row) => <div key={taxKey(row)}><dt>{row.name} ({formatRate(row.rate_milli)})</dt><dd>{usd(row.cents)}</dd></div>)
          : totals.tax > 0 && <div><dt>Tax ({Number(taxRate)}%)</dt><dd>{usd(totals.tax)}</dd></div>}
        {totals.adjustment !== 0 && <div><dt>Adjustment</dt><dd>{totals.adjustment < 0 ? "−" : ""}{usd(Math.abs(totals.adjustment))}</dd></div>}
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
