"use client";
import { useActionState, useState } from "react";
import { Building2, FileText, Hash, Percent, Plus } from "lucide-react";
import { FileField, SavedPicture } from "@/components/file-field";
import { Button, Panel } from "@/components/ui";
import { megabytes } from "@/lib/files";
import { saveCompany, saveNumbering, savePdfLayout, saveSalesDefaults, saveTaxRate } from "@/lib/sales-actions";
import { formatRate, numberingFormats, pdfFontSizes, pdfPapers, salesKinds, salesLabels, salesPlural, type CompanyProfile, type PdfLayout, type SalesKind, type SalesSettings, type TaxRate } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

function Notice({ state }: { state: { message?: string; saved?: boolean } }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

function TaxRow({ tax }: { tax: TaxRate }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveTaxRate.bind(null, tax.id), {});
  return <li><details className="tax-rate">
    <summary><strong>{tax.name}</strong> <span>{formatRate(tax.rate_milli)}</span>{tax.archived && <span className="pill pill-closed">{t("Archived")}</span>}</summary>
    <form action={action} className="form-stack">
      <div className="form-grid">
        <label className="field">{t("Name")}<input name="name" required maxLength={60} defaultValue={tax.name} /></label>
        <label className="field">{t("Rate")}<span className="money-input suffix"><input name="rate" inputMode="decimal" required maxLength={7} defaultValue={tax.rate_milli / 1000} /><span aria-hidden="true">%</span></span></label>
      </div>
      <label className="checkbox-row"><input type="checkbox" name="archived" defaultChecked={tax.archived} /> {t("Archived (no longer offered on new lines; saved documents keep it)")}</label>
      <Notice state={state} />
      <div><Button disabled={pending}>{pending ? t("Saving…") : t("Save tax")}</Button></div>
    </form>
  </details></li>;
}

function FieldError({ state, name }: { state: { fields?: Record<string, string[]> }; name: string }) {
  const t = useT();
  const message = state.fields?.[name]?.[0];
  return message ? <span className="field-error" id={`${name}-error`}>{t(message)}</span> : null;
}

export function CompanyPanel({ company, editable }: { company: CompanyProfile; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveCompany, {});
  const invalid = (name: string) => state.fields?.[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error` } as const : {};
  return <Panel className="sales-settings">
    <h2><Building2 size={17} aria-hidden="true" /> {t("Company details")}</h2>
    <p className="field-hint">{t("Printed at the top of every estimate, invoice and credit note PDF. Leave the name empty to use the workspace name.")}</p>
    <form action={action} className="form-stack">
      <fieldset disabled={!editable} className="form-stack">
        <legend className="visually-hidden">{t("Company details")}</legend>
        <div className="form-grid">
          <label className="field">{t("Business name")}<input name="name" maxLength={150} defaultValue={company.name ?? ""} autoComplete="organization" {...invalid("name")} /><FieldError state={state} name="name" /></label>
          <label className="field">{t("Phone")}<input name="phone" type="tel" maxLength={60} defaultValue={company.phone ?? ""} {...invalid("phone")} /><FieldError state={state} name="phone" /></label>
          <label className="field">{t("Email")}<input name="email" type="email" maxLength={255} defaultValue={company.email ?? ""} {...invalid("email")} /><FieldError state={state} name="email" /></label>
          <label className="field">{t("Website")}<input name="website" maxLength={255} placeholder="smartchoice.com" defaultValue={company.website ?? ""} {...invalid("website")} /><FieldError state={state} name="website" /></label>
          <label className="field">{t("Tax ID (EIN)")}<input name="tax_id" maxLength={60} defaultValue={company.tax_id ?? ""} {...invalid("tax_id")} /><FieldError state={state} name="tax_id" /></label>
        </div>
        <label className="field">{t("Address")}<textarea name="address" rows={3} maxLength={1000} defaultValue={company.address ?? ""} {...invalid("address")} /><FieldError state={state} name="address" /></label>
        <div className="company-logo">
          {company.logo ? <SavedPicture key={company.logo} src={company.logo} name="remove_logo" label={t("Current logo")} wide /> : <p className="muted">{t("No logo yet. PDFs show the business name instead.")}</p>}
          <FileField name="logo" label={company.logo ? t("Replace logo") : t("Logo")} accept="image/png,image/jpeg" maxBytes={megabytes(300 / 1024)} keep={!state.saved}
            hint={t("PNG or JPEG, up to 300 KB. A wide logo prints best.")} error={state.fields?.logo && <FieldError state={state} name="logo" />} />
        </div>
      </fieldset>
      <Notice state={state} />
      {editable ? <div><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save company details")}</Button></div>
        : <p className="field-hint">{t("Only administrators can change company details.")}</p>}
    </form>
  </Panel>;
}

/** How every PDF looks: estimates, invoices, credit notes, contracts, proposals and project closeouts. */
export function PdfLayoutPanel({ layout, brandColor, editable }: { layout: PdfLayout; brandColor: string; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePdfLayout, {});
  const [color, setColor] = useState(layout.heading_color);
  const invalid = (name: string) => state.fields?.[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error` } as const : {};
  return <Panel className="sales-settings">
    <h2><FileText size={17} aria-hidden="true" /> {t("PDF layout")}</h2>
    <p className="field-hint">{t("Used for every PDF: estimates, invoices, credit notes, contracts, proposals and project closeouts.")}</p>
    <form action={action} className="form-stack">
      <fieldset disabled={!editable} className="form-stack">
        <legend className="visually-hidden">{t("PDF layout")}</legend>
        <div className="form-grid">
          <label className="field">{t("Paper size")}<select name="paper" defaultValue={layout.paper}>{Object.entries(pdfPapers).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
          <label className="field">{t("Orientation")}<select name="orientation" defaultValue={layout.orientation}><option value="portrait">{t("Portrait (tall)")}</option><option value="landscape">{t("Landscape (wide)")}</option></select></label>
          <label className="field">{t("Text size")}<select name="font_size" defaultValue={layout.font_size}>{Object.entries(pdfFontSizes).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
          <label className="field">{t("Signature on contracts and proposals")}<select name="signing_record" defaultValue={layout.signing_record}><option value="top">{t("At the top, before the text")}</option><option value="bottom">{t("At the end, after the text")}</option></select></label>
        </div>
        <div className="field">
          <label htmlFor="pdf-heading-color">{t("Heading colour")}</label>
          <div className="pdf-color-row">
            <input type="color" aria-label={t("Choose the heading colour")} value={color || brandColor} onChange={(event) => setColor(event.currentTarget.value)} />
            <input id="pdf-heading-color" name="heading_color" value={color} onChange={(event) => setColor(event.currentTarget.value.trim())} placeholder={t("Brand colour ({brandColor})", { brandColor })}
              pattern="#[0-9a-fA-F]{6}" maxLength={7} spellCheck={false} autoComplete="off" {...invalid("heading_color")} />
            {color && <Button type="button" size="compact" onClick={() => setColor("")}>{t("Use the brand colour")}</Button>}
          </div>
          <span className="field-hint">{t("The line under the header and the table headings. Their text turns white or dark, whichever reads better.")}</span>
          <FieldError state={state} name="heading_color" />
        </div>
        <label className="checkbox-row"><input type="checkbox" name="show_status" defaultChecked={layout.show_status} /> {t("Show the status (Unpaid, Paid, Signed…)")} <span className="muted">{t("Void and draft always show.")}</span></label>
        <label className="checkbox-row"><input type="checkbox" name="page_numbers" defaultChecked={layout.page_numbers} /> {t("Number the pages (Page 1 of 2)")}</label>
        <label className="field">{t("Footer (optional)")}<textarea name="footer" rows={2} maxLength={300} defaultValue={layout.footer} placeholder={t("Licensed and insured · License CGC1234567 · Thank you for your business")} {...invalid("footer")} />
          <span className="field-hint">{t("Printed at the bottom of every page, up to 300 characters.")}</span><FieldError state={state} name="footer" /></label>
      </fieldset>
      <Notice state={state} />
      {editable ? <div><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save PDF layout")}</Button></div>
        : <p className="field-hint">{t("Only administrators can change the PDF layout.")}</p>}
    </form>
  </Panel>;
}

export function TaxRatesPanel({ taxes, editable }: { taxes: TaxRate[]; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveTaxRate.bind(null, null), {});
  return <Panel className="sales-settings">
    <h2><Percent size={17} aria-hidden="true" /> {t("Tax rates")}</h2>
    <p className="field-hint">{t("Staff tick these on each line of an estimate or invoice. A line can carry up to three, such as state and county tax.")}</p>
    {taxes.length ? <ul className="tax-rate-list">{taxes.map((tax) => editable ? <TaxRow key={tax.id} tax={tax} />
      : <li key={tax.id}><strong>{tax.name}</strong> {formatRate(tax.rate_milli)}{tax.archived && ` ${t("(archived)")}`}</li>)}</ul> : <p className="muted">{t("No tax rates yet.")}</p>}
    {editable && <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
      <h3>{t("Add a tax")}</h3>
      <div className="form-grid">
        <label className="field">{t("Name")}<input name="name" required maxLength={60} placeholder={t("State sales tax")} /></label>
        <label className="field">{t("Rate")}<span className="money-input suffix"><input name="rate" inputMode="decimal" required maxLength={7} placeholder="6.25" /><span aria-hidden="true">%</span></span></label>
      </div>
      <Notice state={state} />
      <div><Button disabled={pending}><Plus size={15} aria-hidden="true" />{pending ? t("Adding…") : t("Add tax")}</Button></div>
    </form>}
  </Panel>;
}

export function DefaultsPanel({ defaults, editable }: { defaults: SalesSettings["defaults"]; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveSalesDefaults, {});
  return <Panel className="sales-settings">
    <h2><FileText size={17} aria-hidden="true" /> {t("Usual notes and terms")}</h2>
    <p className="field-hint">{t("New documents start with these texts. Staff can change them on each one.")}</p>
    <form action={action} className="form-stack">
      <fieldset disabled={!editable} className="numbering-grid">
        <legend className="visually-hidden">{t("Usual notes and terms")}</legend>
        {salesKinds.map((kind) => <fieldset key={`${kind}-${defaults[kind]?.notes}-${defaults[kind]?.terms}`} className="numbering-kind"><legend>{t(salesPlural[kind])}</legend>
          <div className="form-stack">
            <label className="field">{t("Customer-visible notes")}<textarea name={`${kind}_notes`} rows={3} maxLength={3000} defaultValue={defaults[kind]?.notes ?? ""} /></label>
            <label className="field">{t("Terms and conditions")}<textarea name={`${kind}_terms`} rows={5} maxLength={20000} defaultValue={defaults[kind]?.terms ?? ""} /></label>
          </div></fieldset>)}
      </fieldset>
      <Notice state={state} />
      {editable && <div><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save texts")}</Button></div>}
    </form>
  </Panel>;
}

export function NumberingPanel({ numbering, editable }: { numbering: SalesSettings["numbering"]; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveNumbering, {});
  return <Panel className="sales-settings">
    <h2><Hash size={17} aria-hidden="true" /> {t("Document numbers")}</h2>
    <p className="field-hint">{t("Each new document takes the next number. A number already in use, such as one brought over from the old CRM, is skipped.")}</p>
    <form action={action} className="form-stack">
      <fieldset disabled={!editable} className="numbering-grid">
        <legend className="visually-hidden">{t("Numbering for each document type")}</legend>
        {(Object.keys(numbering) as SalesKind[]).map((kind) => <fieldset key={kind} className="numbering-kind">
          <legend>{t(`${salesLabels[kind]}s`)} · {t("next is")} <strong>{numbering[kind].preview}</strong></legend>
          <div className="form-grid">
            <label className="field">{t("Prefix")}<input name={`${kind}_prefix`} maxLength={20} defaultValue={numbering[kind].prefix} /></label>
            <label className="field">{t("Next number")}<input name={`${kind}_next`} inputMode="numeric" required maxLength={9} defaultValue={numbering[kind].next_number} /></label>
            <label className="field">{t("Digits")}<input name={`${kind}_padding`} inputMode="numeric" required maxLength={2} defaultValue={numbering[kind].padding} /></label>
            <label className="field">{t("Format")}<select name={`${kind}_format`} defaultValue={numbering[kind].format}>
              {Object.entries(numberingFormats).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
          </div>
        </fieldset>)}
      </fieldset>
      <Notice state={state} />
      {editable ? <div><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save numbering")}</Button></div>
        : <p className="field-hint">{t("Only administrators can change numbering.")}</p>}
    </form>
  </Panel>;
}
