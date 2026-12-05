"use client";
import { useActionState } from "react";
import { Building2, Hash, Percent, Plus } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { saveCompany, saveNumbering, saveTaxRate } from "@/lib/sales-actions";
import { formatRate, numberingFormats, salesLabels, type CompanyProfile, type SalesKind, type SalesSettings, type TaxRate } from "@/lib/sales";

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

function FieldError({ state, name }: { state: { fields?: Record<string, string[]> }; name: string }) {
  const message = state.fields?.[name]?.[0];
  return message ? <span className="field-error" id={`${name}-error`}>{message}</span> : null;
}

export function CompanyPanel({ company, editable }: { company: CompanyProfile; editable: boolean }) {
  const [state, action, pending] = useActionState(saveCompany, {});
  const invalid = (name: string) => state.fields?.[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error` } as const : {};
  return <Panel className="sales-settings">
    <h2><Building2 size={17} aria-hidden="true" /> Company details</h2>
    <p className="field-hint">Printed at the top of every estimate, invoice and credit note PDF. Leave the name empty to use the workspace name.</p>
    <form action={action} className="form-stack">
      <fieldset disabled={!editable} className="form-stack">
        <legend className="visually-hidden">Company details</legend>
        <div className="form-grid">
          <label className="field">Business name<input name="name" maxLength={150} defaultValue={company.name ?? ""} autoComplete="organization" {...invalid("name")} /><FieldError state={state} name="name" /></label>
          <label className="field">Phone<input name="phone" type="tel" maxLength={60} defaultValue={company.phone ?? ""} {...invalid("phone")} /><FieldError state={state} name="phone" /></label>
          <label className="field">Email<input name="email" type="email" maxLength={255} defaultValue={company.email ?? ""} {...invalid("email")} /><FieldError state={state} name="email" /></label>
          <label className="field">Website<input name="website" maxLength={255} placeholder="smartchoice.com" defaultValue={company.website ?? ""} {...invalid("website")} /><FieldError state={state} name="website" /></label>
          <label className="field">Tax ID (EIN)<input name="tax_id" maxLength={60} defaultValue={company.tax_id ?? ""} {...invalid("tax_id")} /><FieldError state={state} name="tax_id" /></label>
        </div>
        <label className="field">Address<textarea name="address" rows={3} maxLength={1000} defaultValue={company.address ?? ""} {...invalid("address")} /><FieldError state={state} name="address" /></label>
        <div className="company-logo">
          {/* eslint-disable-next-line @next/next/no-img-element -- small data URI from the API, not optimisable */}
          {company.logo ? <img src={company.logo} alt="Current logo" /> : <p className="muted">No logo yet. PDFs show the business name instead.</p>}
          <label className="field">{company.logo ? "Replace logo" : "Logo"}<input name="logo" type="file" accept="image/png,image/jpeg" {...invalid("logo")} />
            <span className="field-hint">PNG or JPEG, up to 300 KB. A wide logo prints best.</span><FieldError state={state} name="logo" /></label>
          {company.logo && <label className="checkbox-row"><input type="checkbox" name="remove_logo" /> Remove the logo</label>}
        </div>
      </fieldset>
      <Notice state={state} />
      {editable ? <div><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save company details"}</Button></div>
        : <p className="field-hint">Only administrators can change company details.</p>}
    </form>
  </Panel>;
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
