"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui";
import { saveLeadForm } from "@/lib/lead-form-actions";
import type { FieldOption, LeadFormRecord } from "@/lib/lead-forms";
import type { LeadCatalog } from "@/lib/leads";
import type { StaffMember } from "@/lib/crm";

type Props = { form?: LeadFormRecord; options: FieldOption[]; catalog: LeadCatalog; staff: StaffMember[] };

/** Builds or edits a web-to-lead form: where its leads go and which fields it asks for. */
export function LeadFormEditor({ form, options, catalog, staff }: Props) {
  const [state, action, pending] = useActionState(saveLeadForm.bind(null, form?.id ?? null), {});
  const mode = (name: string) => {
    const field = form?.fields.find((item) => item.name === name);
    return field ? (field.required ? "required" : "optional") : form ? "off" : name === "email" ? "required" : ["phone", "description"].includes(name) ? "optional" : "off";
  };
  const error = (name: string) => state.fields?.[name]?.[0];
  const [channel, setChannel] = useState(form?.channel ?? "web");
  const web = channel === "web";
  return <form action={action} className="form-stack">
    {!form && <fieldset className="lead-form-fields"><legend>Where the leads come from</legend>
      <label className="checkbox-row"><input type="radio" name="channel" value="web" checked={web} onChange={() => setChannel("web")} /> A form on your website (you get a link and embed code)</label>
      <label className="checkbox-row"><input type="radio" name="channel" value="facebook" checked={!web} onChange={() => setChannel("facebook")} /> Facebook lead ads</label>
    </fieldset>}
    <label className="field">{web ? "Form name" : "Name for this route"}<input name="name" required maxLength={120} defaultValue={form?.name} aria-invalid={Boolean(error("name"))} placeholder={web ? undefined : "Facebook roofing ads"} /></label>
    {!web && <label className="field">Facebook form ID (optional)<input name="facebook_form_id" inputMode="numeric" pattern="[0-9]{1,40}" maxLength={40} defaultValue={form?.facebook_form_id ?? ""} aria-invalid={Boolean(error("facebook_form_id"))} />
      <small className="field-hint">Leave empty to take leads from every Facebook lead form. A route with a form ID wins over the catch-all for that form.</small></label>}
    <div className="form-grid">
      <label className="field">New leads get the status
        <select name="status" required defaultValue={form?.status ?? catalog.statuses[0]?.key}>
          {catalog.statuses.map((status) => <option key={status.key} value={status.key}>{status.name}</option>)}
        </select></label>
      <label className="field">Source
        <select name="source" required defaultValue={form?.source ?? (catalog.sources.some((source) => source.key === "website") ? "website" : catalog.sources[0]?.key)}>
          {catalog.sources.map((source) => <option key={source.key} value={source.key}>{source.name}</option>)}
        </select></label>
      <label className="field">Assign new leads to
        <select name="assigned_to" defaultValue={form?.assigned_to ?? ""}>
          <option value="">Nobody (lead managers are told)</option>
          {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select></label>
      {web && <label className="field">Button text<input name="submit_label" maxLength={60} defaultValue={form?.submit_label ?? "Send"} /></label>}
    </div>
    {web && <fieldset className="lead-form-fields">
      <legend>Fields to ask for</legend>
      <p className="field-hint">Name is always asked and required.</p>
      {options.map((option) => <label className="field lead-form-field" key={option.name}><span>{option.label}</span>
        <select name={`field_${option.name}`} defaultValue={mode(option.name)} aria-label={`${option.label} field`}>
          <option value="off">Don’t ask</option>
          <option value="optional">Optional</option>
          <option value="required">Required</option>
        </select></label>)}
    </fieldset>}
    {web && <label className="field">Message after sending<textarea name="success_message" rows={3} maxLength={500} defaultValue={form?.success_message ?? "Thank you. We will be in touch soon."} /></label>}
    <label className="checkbox-row"><input type="checkbox" name="notify" defaultChecked={form?.notify ?? true} /> Notify the assignee, or lead managers, about each new lead</label>
    <label className="checkbox-row"><input type="checkbox" name="allow_duplicates" defaultChecked={form?.allow_duplicates ?? true} /> Create a new lead even when the email is already a lead (off adds a note to the existing lead)</label>
    <label className="checkbox-row"><input type="checkbox" name="is_active" defaultChecked={form?.is_active ?? true} /> Accept submissions</label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div><Button variant="primary" disabled={pending}>{pending ? "Saving…" : form ? "Save" : web ? "Create form" : "Create route"}</Button></div>
  </form>;
}
