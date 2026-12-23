"use client";
import { useState, useTransition, type FormEvent } from "react";
import { Eye, ListChecks, Pencil } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { FieldValue } from "./field-value";
import { revealFieldValue, saveFieldValues, type FieldState } from "@/lib/custom-field-actions";
import { choices, isDay, type CustomFieldRecord, type CustomFieldValue } from "@/lib/custom-fields";
import { useT } from "@/components/i18n-provider";

export const inputName = (field: CustomFieldValue) => `field_${field.id}`;

export function FieldInput({ field, error }: { field: CustomFieldValue; error?: string }) {
  const t = useT();
  const name = inputName(field);
  const value = field.value ?? "";
  const described = { "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${name}-error` : undefined };
  const problem = error && <span className="field-error" id={`${name}-error`}>{t(error)}</span>;
  if (field.type === "multiselect") {
    const picked = choices(field.value);
    const options = [...field.options, ...picked.filter((choice) => !field.options.includes(choice))];
    return <fieldset className="staff-picker wide"><legend>{field.name}</legend><div className="staff-options">{options.map((option) => <label className="staff-option" key={option}>
      <input type="checkbox" name={name} value={option} defaultChecked={picked.includes(option)} /> {option}</label>)}</div>{problem}</fieldset>;
  }
  if (field.type === "select") return <label className="field">{field.name}<select name={name} defaultValue={value} {...described}><option value="">{t("Not set")}</option>
    {(value && !field.options.includes(value) ? [value, ...field.options] : field.options).map((option) => <option key={option}>{option}</option>)}</select>{problem}</label>;
  if (field.sensitive) return <div className="field"><label>{field.name}<textarea name={name} rows={2} maxLength={2000} autoComplete="off" placeholder={field.filled ? t("Saved. Leave blank to keep it.") : ""} {...described} /></label>
    {field.filled && <label className="checkbox-row"><input type="checkbox" name={`clear_${field.id}`} /> {t("Remove what is saved")}</label>}{problem}</div>;
  if (field.type === "textarea") return <label className="field wide">{field.name}<textarea name={name} rows={4} maxLength={20000} defaultValue={value} {...described} />{problem}</label>;
  return <label className="field">{field.name}<input name={name} maxLength={2000} defaultValue={value}
    type={field.type === "date" && (!value || isDay(value)) ? "date" : "text"} inputMode={field.type === "number" ? "decimal" : undefined} {...described} />{problem}</label>;
}

/** Only what changed, so saving never touches a field someone else edited meanwhile. */
export function changes(fields: CustomFieldValue[], data: FormData) {
  const values: Record<string, string | string[]> = {};
  for (const field of fields) {
    if (field.type === "multiselect") {
      const picked = data.getAll(inputName(field)).map(String);
      if (picked.length !== choices(field.value).length || picked.some((choice) => !choices(field.value).includes(choice))) values[field.id] = picked;
      continue;
    }
    const typed = String(data.get(inputName(field)) ?? "").replace(/\r\n/g, "\n").trim();
    if (field.sensitive) {
      if (typed) values[field.id] = typed;
      else if (data.get(`clear_${field.id}`) === "on") values[field.id] = "";
    } else if (typed !== (field.value ?? "")) values[field.id] = typed;
  }
  return values;
}

function Sensitive({ field, record }: { field: CustomFieldValue; record: number }) {
  const t = useT();
  const [shown, setShown] = useState<{ value?: string; message?: string }>({});
  const [busy, start] = useTransition();
  if (shown.value !== undefined) return <FieldValue type={field.type} value={shown.value} />;
  return <><Button type="button" size="compact" disabled={busy} onClick={() => start(async () => setShown(await revealFieldValue(field.id, record)))}>
    <Eye size={14} aria-hidden="true" /> {busy ? t("Opening…") : t("Show")}<span className="visually-hidden"> {field.name}</span></Button>
    {shown.message && <span className="field-error" role="alert">{t(shown.message)}</span>}</>;
}

export function CustomFieldsPanel({ type, id, fields, editable }: { type: CustomFieldRecord; id: number; fields: CustomFieldValue[]; editable: boolean }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [state, setState] = useState<FieldState>({});
  const [busy, start] = useTransition();
  const open = fields.filter((field) => field.editable);
  const filled = fields.filter((field) => field.filled);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = changes(open, new FormData(event.currentTarget));
    if (!Object.keys(values).length) return setEditing(false);
    start(async () => {
      const result = await saveFieldValues(type, id, values);
      setState(result);
      if (result.saved) setEditing(false);
    });
  }

  return <Panel className="work-panel no-print" aria-labelledby="custom-fields-heading">
    <header className="work-heading"><ListChecks size={17} aria-hidden="true" /><h2 id="custom-fields-heading">{t("More details")}</h2>
      {editable && !editing && open.length > 0 && <Button type="button" size="compact" className="heading-action" onClick={() => { setState({}); setEditing(true); }}><Pencil size={14} aria-hidden="true" />{t("Edit details")}</Button>}</header>
    {state.saved && !editing && <p className="notice success" role="status">{t("Details saved.")}</p>}
    {editing ? <form onSubmit={submit} className="follow-form">
      <div className="form-grid custom-field-inputs">{open.map((field) => <FieldInput key={field.id} field={field} error={state.fields?.[`values.${field.id}`]?.[0]} />)}</div>
      {open.length < fields.length && <p className="field-hint">{t("Details the customer already received with this document can't change, so they aren't listed here.")}</p>}
      {state.message && !state.saved && <p className="field-error" role="alert">{t(state.message)}</p>}
      <div className="form-actions compact"><Button type="button" size="compact" onClick={() => setEditing(false)}>{t("Cancel")}</Button>
        <Button type="submit" variant="primary" size="compact" disabled={busy}>{busy ? t("Saving…") : t("Save details")}</Button></div>
    </form> : filled.length ? <dl className="custom-fields">{filled.map((field) => <div key={field.id}>
      <dt>{field.name}{field.customer_visible && <span className="pill">{t("Customer sees this")}</span>}</dt>
      <dd>{field.sensitive ? <Sensitive field={field} record={id} /> : <FieldValue type={field.type} value={field.value ?? ""} />}</dd></div>)}</dl>
      : <p className="work-empty">{t("Nothing filled in yet.")}</p>}
  </Panel>;
}
