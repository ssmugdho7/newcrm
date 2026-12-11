"use client";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui";
import { saveFieldDefinition, type FieldState } from "@/lib/custom-field-actions";
import { fieldTypeLabels, type CustomFieldDefinition, type CustomFieldRecord, type CustomFieldType } from "@/lib/custom-fields";

type Records = Partial<Record<CustomFieldRecord, string>>;
const hasChoices = (type: CustomFieldType) => type === "select" || type === "multiselect";

function Notice({ state }: { state: FieldState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

function Shared({ type, portal, field }: { type: CustomFieldType; portal: boolean; field?: CustomFieldDefinition }) {
  return <>
    {hasChoices(type) && <label className="field">Choices, one per line<textarea name="options" rows={5} required defaultValue={field?.options.join("\n")} /></label>}
    {portal && <label className="checkbox-row"><input type="checkbox" name="customer_visible" defaultChecked={field?.customer_visible} /> Customers see it in their portal, including what is already filled in</label>}
    <label className="checkbox-row"><input type="checkbox" name="sensitive" defaultChecked={field?.sensitive} /> Sensitive: hide the value until someone asks for it, and record who looked</label>
  </>;
}

export function NewFieldForm({ records, portalRecords }: { records: Records; portalRecords: CustomFieldRecord[] }) {
  const [record, setRecord] = useState<CustomFieldRecord>("project");
  const [type, setType] = useState<CustomFieldType>("text");
  const [state, action, busy] = useActionState(saveFieldDefinition.bind(null, null), {});
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">Name<input name="name" required maxLength={150} placeholder="Gate code" /></label>
      <label className="field">On<select name="record_type" value={record} onChange={(event) => setRecord(event.target.value as CustomFieldRecord)}>
        {Object.entries(records).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="field">Kind<select name="type" value={type} onChange={(event) => setType(event.target.value as CustomFieldType)}>
        {Object.entries(fieldTypeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    </div>
    <Shared type={type} portal={portalRecords.includes(record)} />
    <Notice state={state} />
    <div><Button variant="primary" disabled={busy}>{busy ? "Adding…" : "Add field"}</Button></div>
  </form>;
}

export function FieldRow({ field, portal }: { field: CustomFieldDefinition; portal: boolean }) {
  const [state, action, busy] = useActionState(saveFieldDefinition.bind(null, field.id), {});
  return <li><details className="tax-rate">
    <summary><strong>{field.name}</strong><span className="muted">{fieldTypeLabels[field.type]} · filled in on {field.values_count}</span>
      {field.customer_visible && <span className="pill">Customers see it</span>}{field.sensitive && <span className="pill">Sensitive</span>}{field.hidden && <span className="pill">Hidden</span>}</summary>
    <form action={action} className="form-stack" key={JSON.stringify(field)}>
      <div className="form-grid"><label className="field">Name<input name="name" required maxLength={150} defaultValue={field.name} /></label>
        <label className="field">Order<input name="position" type="number" min={0} max={9999} defaultValue={field.position} /></label></div>
      <Shared type={field.type} portal={portal} field={field} />
      <label className="checkbox-row"><input type="checkbox" name="hidden" defaultChecked={field.hidden} /> Hide this field everywhere. What is filled in is kept.</label>
      <Notice state={state} />
      <div><Button disabled={busy}>{busy ? "Saving…" : "Save field"}</Button></div>
    </form>
  </details></li>;
}
