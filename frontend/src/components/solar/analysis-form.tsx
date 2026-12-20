"use client";

import { useActionState } from "react";
import { Sun } from "lucide-react";
import { Button } from "@/components/ui";
import { createAnalysis, type SolarState } from "@/lib/solar-actions";
import type { SolarEquipment } from "@/lib/solar";

type Prefill = { first_name?: string; last_name?: string; email?: string | null; phone?: string | null; address?: string | null; city?: string | null; state?: string | null; zip?: string | null };

/** A new analysis, typed in by staff (optionally for a lead, prefilled from it). */
export function SolarAnalysisForm({ leadId, prefill, equipment, utilities, googleEnabled, defaultState, defaultWatts }: {
  leadId: number | null; prefill: Prefill; equipment: SolarEquipment[]; utilities: { id: number; name: string }[];
  googleEnabled: boolean; defaultState: string; defaultWatts: number;
}) {
  const [state, action, pending] = useActionState<SolarState, FormData>(createAnalysis.bind(null, leadId), {});
  const error = (name: string) => state.fields?.[name]?.[0];
  const panels = equipment.filter((item) => item.kind === "panel" && item.active);
  const inverters = equipment.filter((item) => item.kind === "inverter" && item.active);
  const field = (name: keyof Prefill, label: string, props: Record<string, unknown> = {}) => <label className="field">{label}
    <input name={name} defaultValue={prefill[name] ?? (name === "state" ? defaultState : "")} aria-invalid={Boolean(error(name))} {...props} />
    {error(name) && <small className="field-error">{error(name)}</small>}
  </label>;

  return <form action={action} className="solar-form">
    <fieldset className="form-grid">
      <legend>Who and where</legend>
      {field("first_name", "First name", { required: true, maxLength: 100, autoComplete: "off" })}
      {field("last_name", "Last name", { maxLength: 100, autoComplete: "off" })}
      {field("email", "Email", { type: "email", maxLength: 191, autoComplete: "off" })}
      {field("phone", "Phone", { type: "tel", maxLength: 50, autoComplete: "off" })}
      {field("address", "Street address", { required: true, maxLength: 255, autoComplete: "off" })}
      {field("city", "City", { maxLength: 100, autoComplete: "off" })}
      {field("state", "State", { maxLength: 2, autoComplete: "off" })}
      {field("zip", "ZIP code", { maxLength: 20, inputMode: "numeric", autoComplete: "off" })}
    </fieldset>
    <fieldset className="form-grid">
      <legend>Electricity use</legend>
      <label className="field">Yearly use (kWh)<input name="annual_consumption_kwh" inputMode="decimal" placeholder="12000" aria-invalid={Boolean(error("annual_consumption_kwh"))} />
        {error("annual_consumption_kwh") && <small className="field-error">{error("annual_consumption_kwh")}</small>}</label>
      <label className="field">Or average monthly bill ($)<input name="average_monthly_bill" inputMode="decimal" placeholder="175" aria-invalid={Boolean(error("average_monthly_bill"))} />
        {error("average_monthly_bill") && <small className="field-error">{error("average_monthly_bill")}</small>}</label>
      <label className="field">Utility<select name="utility_id" defaultValue=""><option value="">Not sure</option>
        {utilities.map((utility) => <option key={utility.id} value={utility.id}>{utility.name}</option>)}</select></label>
    </fieldset>
    <fieldset className="form-grid">
      <legend>System</legend>
      <label className="field">Panel<select name="panel_equipment_id" defaultValue=""><option value="">Any ({defaultWatts} W, default price)</option>
        {panels.map((panel) => <option key={panel.id} value={panel.id}>{panel.label}{panel.watts ? ` (${panel.watts} W)` : ""}</option>)}</select></label>
      <label className="field">Panel size (W)<input name="panel_watts" inputMode="numeric" placeholder={`${defaultWatts}`} aria-invalid={Boolean(error("panel_watts"))} />
        {error("panel_watts") && <small className="field-error">{error("panel_watts")}</small>}</label>
      <label className="field">Inverter<select name="inverter_equipment_id" defaultValue=""><option value="">None chosen</option>
        {inverters.map((inverter) => <option key={inverter.id} value={inverter.id}>{inverter.label}</option>)}</select></label>
      <label className="field">How to size it<select name="method" defaultValue={googleEnabled ? "google_solar" : "quick_estimate"}>
        <option value="google_solar">Google roof data (falls back to the quick estimate)</option>
        <option value="quick_estimate">Quick estimate</option>
      </select></label>
    </fieldset>
    {!googleEnabled && <p className="muted">Google roof data is off until an administrator adds a Google key under Add-ons and connections, so analyses use the quick estimate.</p>}
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions"><Button variant="primary" disabled={pending}><Sun size={16} aria-hidden="true" /> {pending ? "Working it out…" : "Run the analysis"}</Button></div>
  </form>;
}
