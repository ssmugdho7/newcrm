"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, MapPin, Save } from "lucide-react";
import { AgreementEditorTools, TemplatePicker } from "./agreement-editor-tools";
import { ContractTextEditor, type ContractEditorApi } from "./contract-text-editor";
import { AddContractType } from "./contract-types";
import { PartyPicker } from "./party-picker";
import { listError, PeoplePicker } from "../people-picker";
import { LineItemsEditor } from "../sales/line-items-editor";
import { changes, FieldInput, inputName } from "../custom-fields/panel";
import { Button, Panel } from "../ui";
import { agreementOptions, liveFields, saveAgreement, type AgreementState, type Party } from "@/lib/agreement-actions";
import { agreementBase, type Agreement, type AgreementKind, type AgreementOptions, type LiveFields, type NamedRef } from "@/lib/agreements";
import type { CustomFieldValue } from "@/lib/custom-fields";
import type { TaxRate } from "@/lib/sales";
import { fieldsIn, isInitials } from "@/lib/document-html";
import { useT } from "@/components/i18n-provider";

export type AgreementTab = { id: string; label: string; count?: number; content: ReactNode };
type Props = {
  kind: AgreementKind;
  agreement?: Agreement;
  party: Party | null;
  project?: number | null;
  options: AgreementOptions;
  fields: CustomFieldValue[];
  /** The tax rates a proposal's lines can carry. */
  taxes?: TaxRate[];
  editable: boolean;
  today: string;
  /** The tabs after Content: attachments, comments and so on. They only exist once it is saved. */
  tabs?: AgreementTab[];
  startTab?: string;
  /** The logo above the text, as the customer sees it. */
  letterhead?: ReactNode;
  /** The text as it was signed, for one that can't change any more. */
  signedText?: ReactNode;
  notice?: ReactNode;
};

/** Which box on the form a field of the text comes from. */
const boxes: Record<string, string> = { contract_subject: "title", proposal_subject: "title", contract_contract_value: "value", contract_datestart: "starts_on", contract_dateend: "ends_on", proposal_open_till: "valid_until", contract_description: "description", contract_type: "type", project_name: "project", proposal_total: "value", proposal_date: "proposal_date", proposal_assigned: "assigned_to", proposal_proposal_to: "to_name", proposal_email: "to_email", proposal_phone: "to_phone", proposal_address: "to_address", proposal_city: "to_address", proposal_state: "to_address", proposal_zip: "to_address" };

/**
 * One contract or proposal, laid out like the legacy page: tabs across the top, its details first and the text
 * second. While someone writes, the text shows the real names and amounts from the details.
 */
export function AgreementForm({ kind, agreement, party: startParty, project: startProject = null, options: startOptions, fields, taxes = [], editable, today, tabs = [], startTab, letterhead, signedText, notice }: Props) {
  const t = useT();
  const router = useRouter();
  const contract = kind === "contract";
  const open = editable && (agreement?.editable ?? true);
  const all = ["info", "content", ...tabs.map(({ id }) => id), ...(open ? ["templates"] : [])];
  const [tab, setTab] = useState(startTab && all.includes(startTab) ? startTab : "info");
  const [party, setParty] = useState(startParty);
  const [options, setOptions] = useState(startOptions);
  const [type, setType] = useState(String(agreement?.type?.id ?? ""));
  const [project, setProject] = useState(String(agreement?.project?.id ?? startProject ?? ""));
  const [state, setState] = useState<AgreementState>({});
  const [dirty, setDirty] = useState(false);
  const [live, setLive] = useState<LiveFields>();
  const [used, setUsed] = useState(() => fieldsIn(agreement?.source ?? ""));
  const [saving, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const editor = useRef<ContractEditorApi>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const turn = useRef(0);
  const id = agreement?.id ?? null;
  const error = (name: string) => state.fields?.[name]?.[0];
  const problem = (name: string) => error(name) && <small className="field-error">{t(error(name))}</small>;

  const collect = useCallback(() => {
    const data = new FormData(form.current ?? undefined);
    data.set("custom_fields", JSON.stringify(changes(fields.filter((field) => field.editable), data)));
    return data;
  }, [fields]);

  /** Asks what the fields say now. The newest answer wins. */
  const refreshLive = useCallback((wait = 350) => {
    if (!open) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const mine = ++turn.current;
      const data = collect();
      data.delete("content");
      const result = await liveFields(kind, id, data);
      if (result && mine === turn.current) setLive(result);
    }, wait);
  }, [collect, id, kind, open]);
  useEffect(() => { refreshLive(0); return () => clearTimeout(timer.current); }, [refreshLive, party, type, project]);

  // Closing the page with unsaved work asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const show = (next: string) => {
    setTab(next);
    if (id) window.history.replaceState(null, "", `${window.location.pathname}${next === "info" ? "" : `?tab=${next}`}`);
  };
  const touched = () => { setDirty(true); if (state.saved) setState({}); };
  const textChanged = () => { touched(); setUsed(fieldsIn(editor.current?.value().content ?? "")); };

  const save = () => {
    const element = form.current;
    if (!element || saving) return;
    if (!party && open) { show("info"); setState({ message: contract ? "Choose the customer." : "Choose a customer or a lead.", fields: { customer_account_id: ["Choose who it is for."] } }); return; }
    if (!element.checkValidity()) { show("info"); window.setTimeout(() => element.reportValidity(), 0); return; }
    const data = collect();
    start(async () => {
      const result = await saveAgreement(kind, agreement ? { id: agreement.id, editable: agreement.editable !== false } : null, data);
      setState(result);
      if (!result.saved) { if (result.fields && !result.fields.content) show("info"); return; }
      setDirty(false);
      // The first save opens the page of the new one, on its text, like the legacy CRM.
      if (!agreement && result.id) router.push(`${agreementBase[kind]}/${result.id}?tab=content`);
      else router.refresh();
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (event.target === form.current) save();
  };

  const choose = async (next: Party | null) => {
    setParty(next);
    setProject("");
    touched();
    const loaded = await agreementOptions(kind, next);
    setOptions((now) => ({ ...loaded, types: loaded.types.length ? loaded.types : now.types, staff: loaded.staff ?? now.staff }));
  };
  const goTo = (name: string) => {
    show("info");
    window.setTimeout(() => { const box = form.current?.elements.namedItem(name); const target = box instanceof RadioNodeList ? box[0] : box; if (target instanceof HTMLElement) { target.focus(); target.scrollIntoView({ block: "center" }); } }, 0);
  };
  const empty = live ? used.filter((name) => live[name] && !live[name].value) : [];
  const unknown = live ? used.filter((name) => !live[name] && !isInitials(name)) : [];

  const tabButton = (value: string, label: string, count?: number) => <button key={value} type="button" role="tab" id={`tab-${value}`} aria-selected={tab === value} aria-controls={`panel-${value}`} tabIndex={tab === value ? 0 : -1} onClick={() => show(value)}>
    {label}{count ? <span className="count">{count}</span> : null}</button>;
  const labels: Record<string, ReactNode> = {
    info: tabButton("info", contract ? t("Contract information") : t("Proposal information")), content: tabButton("content", t("Content")),
    ...Object.fromEntries(tabs.map((item) => [item.id, tabButton(item.id, item.label, item.count)])), templates: tabButton("templates", t("Templates")),
  };

  return <div className="contract-page">
    <div className="contract-tabs" role="tablist" aria-label={contract ? t("Contract sections") : t("Proposal sections")} onKeyDown={(event) => {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      const next = all[(all.indexOf(tab) + (event.key === "ArrowRight" ? 1 : -1) + all.length) % all.length];
      show(next);
      document.getElementById(`tab-${next}`)?.focus();
    }}>{all.map((value) => labels[value])}</div>
    {notice}
    <form ref={form} onSubmit={submit} noValidate className="contract-form" hidden={tab !== "info" && tab !== "content"}
      onKeyDown={(event) => { if (event.key.toLowerCase() === "s" && (event.ctrlKey || event.metaKey) && editable) { event.preventDefault(); save(); } }}
      onChange={() => { touched(); refreshLive(); }}>
      {agreement && <input type="hidden" name="revision" value={agreement.revision} />}
      <Panel className="contract-info" hidden={tab !== "info"} id="panel-info" role="tabpanel" aria-labelledby="tab-info" key={`info-${agreement?.revision ?? "new"}`}>
        <fieldset disabled={!editable} className="contract-fields">
          <label className="checkbox-row"><input type="checkbox" name="hidden_from_customer" defaultChecked={agreement?.hidden_from_customer ?? false} /> {t("Hide from customer")}</label>
          <PartyPicker kind={kind} value={party} onChange={choose} locked={!open} error={error("customer_account_id")} />
          {(options.projects.length > 0 || project) && <label className="field">{t("Project")}<select name="project" value={project} onChange={(event) => setProject(event.target.value)}>
            <option value="">{t("No project")}</option>
            {agreement?.project && !options.projects.some((item) => item.id === agreement.project?.id) && <option value={agreement.project.id}>{agreement.project.name}</option>}
            {options.projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{problem("project_id")}</label>}
          <label className="field"><span>{t("Subject")} <span className="required-mark" aria-hidden="true">*</span></span><input name="title" required maxLength={180} defaultValue={agreement?.title} disabled={!open} placeholder={contract ? t("Roof replacement agreement") : t("Kitchen remodel proposal")} aria-invalid={Boolean(error("title")) || undefined} />
            <small className="field-hint">{t("The customer sees the subject too.")}</small>{problem("title")}</label>
          <div className="form-grid">
            {contract && <label className="field">{t("Contract value (USD)")}<span className="money-box"><span aria-hidden="true">$</span><input name="value" inputMode="decimal" maxLength={16} disabled={!open} defaultValue={agreement?.value_cents ? (agreement.value_cents / 100).toFixed(2) : ""} placeholder="12500.00" aria-invalid={Boolean(error("value_cents")) || undefined} /></span>{problem("value_cents")}</label>}
            {contract ? <div className="field"><label htmlFor="contract-type">{t("Contract type")}</label><span className="beside"><select id="contract-type" name="type" value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">{t("Not set")}</option>{options.types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
              {editable && <AddContractType onAdded={(added: NamedRef) => { setOptions((now) => ({ ...now, types: [...now.types, added] })); setType(String(added.id)); touched(); }} />}</span></div>
              : <ProposalDetails agreement={agreement} options={options} open={open} today={today} problem={problem} />}
            {contract && <>
              <label className="field"><span>{t("Start date")} <span className="required-mark" aria-hidden="true">*</span></span><input type="date" name="starts_on" required={open} disabled={!open} defaultValue={agreement ? agreement.starts_on ?? "" : today} /></label>
              <label className="field">{t("End date")}<input type="date" name="ends_on" disabled={!open} defaultValue={agreement?.ends_on ?? ""} aria-invalid={Boolean(error("ends_on")) || undefined} />{problem("ends_on")}</label>
            </>}
          </div>
          <label className="field">{t("Description")}<textarea name={contract ? "description" : "about"} rows={contract ? 5 : 2} maxLength={10000} defaultValue={agreement?.description ?? ""} /><small className="field-hint">{t("Staff only, unless the text uses the description field.")}</small></label>
          {contract && editable && options.staff && <div className="contract-team"><input type="hidden" name="team" value="1" />
            <PeoplePicker name="assignee_ids" legend={t("Assigned staff")} options={options.staff} current={agreement?.assignees} hint={t("They get a notification, and hear when the customer signs, declines or comments.")} error={listError(state.fields, "assignee_ids")} onChange={touched} />
            <label className="checkbox-row"><input type="checkbox" name="restricted" defaultChecked={agreement?.restricted ?? false} /> {t("Only the assigned staff, whoever wrote it and administrators can open this contract")}</label></div>}
          {fields.length > 0 && <CompanyFields fields={fields} errors={state.fields} onFill={() => { touched(); refreshLive(); }} />}
        </fieldset>
      </Panel>
      {!contract && open && <Panel className="contract-info sales-editor proposal-lines" hidden={tab !== "info"} key={`lines-${agreement?.revision ?? "new"}`}>
        <LineItemsEditor document={agreement} taxes={taxes} errors={state.fields} optional onChange={() => { touched(); refreshLive(); }}
          none={<label className="field proposal-total">{t("Total (USD)")}<span className="money-box"><span aria-hidden="true">$</span><input name="value" inputMode="decimal" maxLength={16} defaultValue={agreement?.value_cents && !agreement.items?.length ? (agreement.value_cents / 100).toFixed(2) : ""} placeholder="12500.00" aria-invalid={Boolean(error("value_cents")) || undefined} /></span>
            <small className="field-hint">{t("With line items, the total adds up by itself.")}</small>{problem("value_cents")}</label>} />
      </Panel>}
      <div hidden={tab !== "content"} id="panel-content" role="tabpanel" aria-labelledby="tab-content" className="contract-content">
        {letterhead}
        {open ? <Panel className="contract-writing">
          {(empty.length > 0 || unknown.length > 0) && <div className="notice warning fields-left" role="status"><AlertTriangle size={16} aria-hidden="true" /><div>
            {empty.length > 0 && <p>{t("Still empty in this text:")} {empty.map((name) => { const field = live![name]; const box = field.field && field.on === kind ? `field_${field.field}` : boxes[name];
              return box ? <button key={name} type="button" className="chip" onClick={() => goTo(box)}>{t(field.label)}</button> : field.on === "customer" && party ? <a key={name} className="chip" href={`/admin/${party.type === "lead" ? "leads" : "customers"}/${party.id}`} target="_blank" rel="noopener noreferrer">{t(field.label)}</a> : <span key={name} className="chip">{t(field.label)}</span>; })}</p>}
            {unknown.length > 0 && <p>{t("No such field, so the customer would read it as it is:")} {unknown.map((name) => <code key={name}>{`{${name}}`} </code>)}</p>}
          </div></div>}
          <ContractTextEditor key={agreement?.id ?? "new"} id={`terms-${agreement?.id ?? "new"}`} label={contract ? t("Contract text") : t("Proposal text")} api={editor} live={live ?? {}} onChange={textChanged} required={false}
            defaultValue={agreement?.source ?? ""} defaultFormat={agreement?.source ? agreement.content_format ?? "text" : "html"}
            tools={<AgreementEditorTools kind={kind} editor={editor} title={() => String(new FormData(form.current ?? undefined).get("title") ?? "")} />}
            placeholder={t("Write it as plain text, or start from a template. Leave a blank line between paragraphs. Fields like {client_company} are filled in when you send it.")}
            invalid={Boolean(error("content"))} describedBy={error("content") ? "terms-error" : undefined} />
          {error("content") && <small id="terms-error" className="field-error">{t(error("content"))}</small>}
        </Panel> : signedText}
      </div>
      {editable && <div className="contract-save">
        {state.message ? <p className={state.saved ? "save-note good" : "save-note bad"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : <p className="save-note">{dirty ? t("Not saved yet") : agreement?.status === "sent" && open ? t("The customer reads what you save right away.") : null}</p>}
        <Button type="submit" variant="primary" disabled={saving}><Save size={16} aria-hidden="true" />{saving ? t("Saving…") : contract ? t("Save contract") : t("Save proposal")}</Button></div>}
    </form>
    {tabs.map((item) => <div key={item.id} hidden={tab !== item.id} id={`panel-${item.id}`} role="tabpanel" aria-labelledby={`tab-${item.id}`} className="contract-tab">{item.content}</div>)}
    {open && tab === "templates" && <Panel className="contract-tab contract-templates" id="panel-templates" role="tabpanel" aria-labelledby="tab-templates">
      <p className="field-hint">{t("Insert a template and its fields are filled in with this customer's details. Add or change templates on the")} <a href={`/admin/agreements/templates?kind=${kind}`} target="_blank" rel="noopener noreferrer">{t("Templates page")}</a>.</p>
      <TemplatePicker kind={kind} onPick={(text, format, replace) => { show("content"); window.setTimeout(() => editor.current?.insertTemplate(text, format, replace), 0); }} /></Panel>}
  </div>;
}

/** A proposal's dates, who is in charge, and who it is written to when that isn't the customer's (or lead's) own details. */
function ProposalDetails({ agreement, options, open, today, problem }: { agreement?: Agreement; options: AgreementOptions; open: boolean; today: string; problem: (name: string) => ReactNode }) {
  const t = useT();
  const own = options.recipient;
  const inCharge = agreement?.assigned_to;
  const team = options.team ?? [];
  const people = inCharge && !team.some(({ id }) => id === inCharge.id) ? [...team, inCharge] : team;
  return <>
    <label className="field">{t("Date")}<input type="date" name="proposal_date" disabled={!open} defaultValue={agreement ? agreement.proposal_date ?? "" : today} /></label>
    <label className="field">{t("Open until")}<input type="date" name="valid_until" disabled={!open} defaultValue={agreement?.valid_until ?? ""} />{problem("valid_until")}</label>
    <label className="field">{t("Assigned to")}<select name="assigned_to" key={people.length} defaultValue={inCharge?.id ?? ""}><option value="">{t("Nobody")}</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>{problem("assigned_to")}</label>
    <label className="checkbox-row"><input type="checkbox" name="allow_comments" defaultChecked={agreement?.allow_comments ?? true} /> {t("The customer can comment")}</label>
    <fieldset className="proposal-to" disabled={!open}><legend>{t("Written to")}</legend>
      <p className="field-hint">{t("Leave a box empty to use the customer's or lead's own details, shown in gray.")}</p>
      <div className="form-grid">
        <label className="field">{t("Name")}<input name="to_name" maxLength={160} autoComplete="off" defaultValue={agreement?.to?.name ?? ""} placeholder={own?.name ?? ""} /></label>
        <label className="field">{t("Email")}<input name="to_email" type="email" maxLength={254} autoComplete="off" defaultValue={agreement?.to?.email ?? ""} placeholder={own?.email ?? ""} />{problem("to_email")}</label>
        <label className="field">{t("Phone")}<input name="to_phone" type="tel" maxLength={40} autoComplete="off" defaultValue={agreement?.to?.phone ?? ""} placeholder={own?.phone ?? ""} /></label>
        <label className="field">{t("Address")}<textarea name="to_address" rows={2} maxLength={500} defaultValue={agreement?.to?.address ?? ""} placeholder={own?.address ?? ""} /></label>
      </div></fieldset>
  </>;
}

const part = (fields: CustomFieldValue[], name: RegExp) => fields.find((field) => name.test(field.name) && field.type !== "multiselect" && !field.sensitive);

/** The company's own fields. When they include the property's address, pasting it once fills all of its parts. */
function CompanyFields({ fields, errors, onFill }: { fields: CustomFieldValue[]; errors?: Record<string, string[]>; onFill: () => void }) {
  const t = useT();
  const box = useRef<HTMLFieldSetElement>(null);
  const [map, setMap] = useState<string>();
  const parts = [part(fields, /^property address$/i), part(fields, /^property city$/i), part(fields, /^property state$/i), part(fields, /^property zip/i)];
  const input = (field?: CustomFieldValue) => field && box.current?.querySelector<HTMLInputElement>(`[name="${inputName(field)}"]`);
  const fill = (address: string) => {
    const match = address.trim().match(/^(.+?),\s*([^,]+),\s*([A-Za-z .]+?)\s+(\d{5}(?:-\d{4})?)(?:,\s*(?:USA|United States))?$/);
    (match ? match.slice(1) : [address.trim()]).forEach((value, index) => { const target = input(parts[index]); if (target) target.value = value; });
    onFill();
  };
  const openMap = () => {
    const address = parts.map((field) => input(field)?.value.trim()).filter(Boolean).join(", ");
    setMap(address ? undefined : "Fill in the property address first.");
    if (address) window.open(`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: address })}`, "_blank", "noopener");
  };
  return <fieldset className="company-fields" ref={box}><legend>{t("More details")}</legend>
    {parts[0] && <div className="address-tools"><label className="field">{t("Paste a full address to fill in the fields below")}<input autoComplete="off" maxLength={250} placeholder={t("123 Main St, Tampa, FL 33602")} onChange={(event) => { event.stopPropagation(); if (/\d{5}(-\d{4})?\s*(,.*)?$/.test(event.target.value)) fill(event.target.value); }}
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); fill(event.currentTarget.value); } }} /></label>
      <Button type="button" onClick={openMap}><MapPin size={16} aria-hidden="true" />{t("Open in Google Maps")}</Button>{map && <small className="field-error" role="alert">{t(map)}</small>}</div>}
    <div className="form-grid">{fields.map((field) => field.editable ? <FieldInput key={field.id} field={field} error={errors?.[`values.${field.id}`]?.[0]} />
      : field.filled && !field.sensitive ? <div className="field" key={field.id}>{field.name}<strong>{field.value}</strong></div> : null)}</div>
  </fieldset>;
}
