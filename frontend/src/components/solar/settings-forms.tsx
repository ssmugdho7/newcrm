"use client";

import { useActionState } from "react";
import { Plus, Save } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button } from "@/components/ui";
import { deleteSolarItem, saveSolarEquipment, saveSolarSettings, saveSolarUtility, type SolarState } from "@/lib/solar-actions";
import { equipmentKinds, settingGroups, type SolarEquipment, type SolarNumber, type SolarSettings, type SolarUtility } from "@/lib/solar";

function Message({ state }: { state: SolarState }) {
  if (!state.message) return null;
  return <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p>;
}
const fieldError = (state: SolarState, name: string) => state.fields?.[name]?.[0];

/** The calculator's numbers (legacy Solar Pro settings), grouped, plus the public calculator switches. */
export function SolarSettingsForm({ settings, numbers }: { settings: SolarSettings; numbers: SolarNumber[] }) {
  const [state, action, pending] = useActionState<SolarState, FormData>(saveSolarSettings.bind(null, numbers.map((number) => number.name)), {});
  return <form action={action} className="form-stack solar-settings">
    <fieldset className="form-grid">
      <legend>How it works</legend>
      <label className="field">Price by<select name="pricing_mode" defaultValue={settings.pricing_mode}><option value="panel">Price per panel</option><option value="watt">Price per watt</option></select></label>
      <label className="field">Google roof imagery needed<select name="required_quality" defaultValue={settings.required_quality}>
        <option value="HIGH">High only</option><option value="MEDIUM">Medium or better</option><option value="BASE">Any (base or better)</option></select></label>
      <label className="field">Default state<input name="default_state" defaultValue={settings.default_state} maxLength={2} required aria-invalid={Boolean(fieldError(state, "default_state"))} />
        {fieldError(state, "default_state") && <small className="field-error">{fieldError(state, "default_state")}</small>}</label>
    </fieldset>
    {settingGroups.map((group) => {
      const items = numbers.filter((number) => number.group === group.key);
      return items.length ? <fieldset key={group.key} className="form-grid"><legend>{group.title}</legend>
        {items.map((number) => <label key={number.name} className="field">{number.label}
          <input name={number.name} type="number" step="any" min={number.min} max={number.max} required defaultValue={String(settings[number.name] ?? "")} aria-invalid={Boolean(fieldError(state, number.name))} />
          {fieldError(state, number.name) && <small className="field-error">{fieldError(state, number.name)}</small>}</label>)}
      </fieldset> : null;
    })}
    <fieldset className="form-stack">
      <legend>Public calculator</legend>
      <label className="checkbox-row"><input type="checkbox" name="public_enabled" defaultChecked={settings.public_enabled} /> Anyone with the link can get an estimate</label>
      <label className="checkbox-row"><input type="checkbox" name="public_create_lead" defaultChecked={settings.public_create_lead} /> Make a lead from each new estimate</label>
    </fieldset>
    <Message state={state} />
    <div className="form-actions"><Button variant="primary" disabled={pending}><Save size={16} aria-hidden="true" />{pending ? "Saving…" : "Save settings"}</Button></div>
  </form>;
}

export function SolarEquipmentForm({ item }: { item?: SolarEquipment }) {
  const [state, action, pending] = useActionState<SolarState, FormData>(saveSolarEquipment.bind(null, item?.id ?? null), {});
  return <form action={action} key={item ? undefined : state.stamp} className="form-stack">
    <div className="form-grid">
      <label className="field">Kind<select name="kind" defaultValue={item?.kind ?? "panel"}>{equipmentKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}</select></label>
      <label className="field">Maker<input name="manufacturer" required maxLength={100} defaultValue={item?.manufacturer ?? ""} aria-invalid={Boolean(fieldError(state, "manufacturer"))} /></label>
      <label className="field">Model<input name="model" required maxLength={150} defaultValue={item?.model ?? ""} aria-invalid={Boolean(fieldError(state, "model"))} /></label>
      <label className="field">Watts<input name="watts" inputMode="numeric" defaultValue={item?.watts ?? ""} aria-invalid={Boolean(fieldError(state, "watts"))} /></label>
      <label className="field">Warranty (years)<input name="warranty_years" inputMode="numeric" defaultValue={item?.warranty_years ?? ""} /></label>
      <label className="field">Our cost ($)<input name="cost" inputMode="decimal" defaultValue={item?.cost ?? ""} /></label>
      <label className="field">Sale price ($)<input name="sale_price" inputMode="decimal" defaultValue={item?.sale_price ?? ""} /></label>
    </div>
    <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={item?.active ?? true} /> Offer it in new analyses</label>
    <Message state={state} />
    <div className="form-actions"><Button variant={item ? "secondary" : "primary"} disabled={pending}>{item ? <Save size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}{pending ? "Saving…" : item ? "Save" : "Add equipment"}</Button>
      {item && <DeleteDialog quiet label="Delete" title={`Delete ${item.label}?`} description="Analyses that used it keep their numbers." action={deleteSolarItem.bind(null, "equipment", item.id)} />}</div>
  </form>;
}

export function SolarUtilityForm({ item }: { item?: SolarUtility }) {
  const [state, action, pending] = useActionState<SolarState, FormData>(saveSolarUtility.bind(null, item?.id ?? null), {});
  return <form action={action} key={item ? undefined : state.stamp} className="form-stack">
    <div className="form-grid">
      <label className="field">Name<input name="name" required maxLength={150} defaultValue={item?.name ?? ""} aria-invalid={Boolean(fieldError(state, "name"))} /></label>
      <label className="field">Short name<input name="short_name" maxLength={50} defaultValue={item?.short_name ?? ""} /></label>
      <label className="field">Service area<input name="service_area" maxLength={255} defaultValue={item?.service_area ?? ""} /></label>
      <label className="field">Website<input name="website" type="url" maxLength={255} defaultValue={item?.website ?? ""} aria-invalid={Boolean(fieldError(state, "website"))} /></label>
    </div>
    <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={item?.active ?? true} /> Show it in the calculator</label>
    <Message state={state} />
    <div className="form-actions"><Button variant={item ? "secondary" : "primary"} disabled={pending}>{item ? <Save size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}{pending ? "Saving…" : item ? "Save" : "Add utility"}</Button>
      {item && <DeleteDialog quiet label="Delete" title={`Delete ${item.name}?`} description="Analyses that named it keep their numbers." action={deleteSolarItem.bind(null, "utilities", item.id)} />}</div>
  </form>;
}
