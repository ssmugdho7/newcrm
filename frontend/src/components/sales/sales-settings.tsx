"use client";
import { useActionState } from "react";
import { Hash, Percent, Plus } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { saveNumbering, saveTaxRate } from "@/lib/sales-actions";
import { formatRate, numberingFormats, salesLabels, type SalesKind, type SalesSettings, type TaxRate } from "@/lib/sales";

function Notice({ state }: { state: { message?: string; saved?: boolean } }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

function TaxRow({ tax }: { tax: TaxRate }) {
  const [state, action, pending] = useActionState(saveTaxRate.bind(null, tax.id), {});
  return <li><details className="tax-rate">
    <summary><strong>{tax.name}</strong> <span>{formatRate(tax.rate_milli)}</span>{tax.archived && <span className="pill pill-closed">Archived</span>}</summary>
    <form action={action} className="form-stack">
      <div className="form-grid">
        <label className="field">Name<input name="name" required maxLength={60} defaultValue={tax.name} /></label>
        <label className="field">Rate<span className="money-input suffix"><input name="rate" inputMode="decimal" required maxLength={7} defaultValue={tax.rate_milli / 1000} /><span aria-hidden="true">%</span></span></label>
      </div>
      <label className="checkbox-row"><input type="checkbox" name="archived" defaultChecked={tax.archived} /> Archived (no longer offered on new lines; saved documents keep it)</label>
      <Notice state={state} />
      <div><Button disabled={pending}>{pending ? "Saving…" : "Save tax"}</Button></div>
    </form>
  </details></li>;
}

export function TaxRatesPanel({ taxes, editable }: { taxes: TaxRate[]; editable: boolean }) {
  const [state, action, pending] = useActionState(saveTaxRate.bind(null, null), {});
  return <Panel className="sales-settings">
    <h2><Percent size={17} aria-hidden="true" /> Tax rates</h2>
    <p className="field-hint">Staff tick these on each line of an estimate or invoice. A line can carry up to three, such as state and county tax.</p>
    {taxes.length ? <ul className="tax-rate-list">{taxes.map((tax) => editable ? <TaxRow key={tax.id} tax={tax} />
      : <li key={tax.id}><strong>{tax.name}</strong> {formatRate(tax.rate_milli)}{tax.archived && " (archived)"}</li>)}</ul> : <p className="muted">No tax rates yet.</p>}
    {editable && <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
      <h3>Add a tax</h3>
      <div className="form-grid">
        <label className="field">Name<input name="name" required maxLength={60} placeholder="State sales tax" /></label>
        <label className="field">Rate<span className="money-input suffix"><input name="rate" inputMode="decimal" required maxLength={7} placeholder="6.25" /><span aria-hidden="true">%</span></span></label>
      </div>
      <Notice state={state} />
      <div><Button disabled={pending}><Plus size={15} aria-hidden="true" />{pending ? "Adding…" : "Add tax"}</Button></div>
    </form>}
  </Panel>;
}

export function NumberingPanel({ numbering, editable }: { numbering: SalesSettings["numbering"]; editable: boolean }) {
  const [state, action, pending] = useActionState(saveNumbering, {});
  return <Panel className="sales-settings">
    <h2><Hash size={17} aria-hidden="true" /> Document numbers</h2>
    <p className="field-hint">Each new document takes the next number. A number already in use, such as one brought over from the old CRM, is skipped.</p>
    <form action={action} className="form-stack">
      <fieldset disabled={!editable} className="numbering-grid">
        <legend className="visually-hidden">Numbering for each document type</legend>
        {(Object.keys(numbering) as SalesKind[]).map((kind) => <fieldset key={kind} className="numbering-kind">
          <legend>{salesLabels[kind]}s · next is <strong>{numbering[kind].preview}</strong></legend>
          <div className="form-grid">
            <label className="field">Prefix<input name={`${kind}_prefix`} maxLength={20} defaultValue={numbering[kind].prefix} /></label>
            <label className="field">Next number<input name={`${kind}_next`} inputMode="numeric" required maxLength={9} defaultValue={numbering[kind].next_number} /></label>
            <label className="field">Digits<input name={`${kind}_padding`} inputMode="numeric" required maxLength={2} defaultValue={numbering[kind].padding} /></label>
            <label className="field">Format<select name={`${kind}_format`} defaultValue={numbering[kind].format}>
              {Object.entries(numberingFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
        </fieldset>)}
      </fieldset>
      <Notice state={state} />
      {editable ? <div><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save numbering"}</Button></div>
        : <p className="field-hint">Only administrators can change numbering.</p>}
    </form>
  </Panel>;
}
