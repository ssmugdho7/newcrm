"use client";

import { useActionState } from "react";
import { Check, Send, Sun, X } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui";
import { answerSolarProposal, commentOnPublicSolarProposal, requestSolarEstimate, type SolarState } from "@/lib/solar-actions";
import type { SolarCalculator } from "@/lib/solar";

function Message({ state }: { state: SolarState }) {
  const t = useT();
  if (!state.message) return null;
  return <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>;
}

/** The public calculator (legacy /solar_pro/estimate): who and where, the bill, then the report. */
export function SolarEstimateForm({ calculator }: { calculator: SolarCalculator }) {
  const t = useT();
  const [state, action, pending] = useActionState<SolarState, FormData>(requestSolarEstimate.bind(null, t.locale), {});
  const error = (name: string) => state.fields?.[name]?.[0];
  const input = (name: string, label: string, props: Record<string, unknown> = {}) => <label className="field">{label}
    <input name={name} aria-invalid={Boolean(error(name))} {...props} />{error(name) && <small className="field-error">{t(String(error(name)))}</small>}</label>;
  return <form action={action} className="solar-form">
    <fieldset className="form-grid">
      <legend>{t("About you")}</legend>
      {input("first_name", t("First name"), { required: true, maxLength: 100, autoComplete: "given-name" })}
      {input("last_name", t("Last name"), { required: true, maxLength: 100, autoComplete: "family-name" })}
      {input("email", t("Email"), { type: "email", required: true, maxLength: 191, autoComplete: "email" })}
      {input("phone", t("Phone"), { type: "tel", required: true, maxLength: 20, autoComplete: "tel" })}
    </fieldset>
    <fieldset className="form-grid">
      <legend>{t("Your home")}</legend>
      {input("address", t("Street address"), { required: true, maxLength: 255, autoComplete: "street-address" })}
      {input("city", t("City"), { required: true, maxLength: 100, autoComplete: "address-level2" })}
      {input("state", t("State"), { required: true, maxLength: 2, defaultValue: calculator.default_state, autoComplete: "address-level1" })}
      {input("zip", t("ZIP code"), { required: true, maxLength: 10, inputMode: "numeric", autoComplete: "postal-code" })}
    </fieldset>
    <fieldset className="form-grid">
      <legend>{t("Your electricity")}</legend>
      {input("average_monthly_bill", t("Average monthly bill ($)"), { inputMode: "decimal", placeholder: "175" })}
      {input("annual_consumption_kwh", t("Or yearly use in kWh, if you know it"), { inputMode: "decimal" })}
      {calculator.utilities.length > 0 && <label className="field">{t("Electric company")}<select name="utility_id" defaultValue="">
        <option value="">{t("Not sure")}</option>{calculator.utilities.map((utility) => <option key={utility.id} value={utility.id}>{utility.name}</option>)}</select></label>}
      {calculator.panels.length > 0 && <label className="field">{t("Panel")}<select name="panel_equipment_id" defaultValue="">
        <option value="">{t("Recommended")}</option>{calculator.panels.map((panel) => <option key={panel.id} value={panel.id}>{panel.label} ({panel.watts} W)</option>)}</select></label>}
    </fieldset>
    <div aria-hidden="true" className="visually-hidden"><label>Company website<input name="company_website" tabIndex={-1} autoComplete="off" /></label></div>
    <p className="muted">{t("We use your address to look at your roof and your details to send you the estimate. We'll contact you about it; nothing is sold.")}</p>
    <Message state={state} />
    <div className="form-actions"><Button variant="primary" disabled={pending}><Sun size={16} aria-hidden="true" />{pending ? t("Working it out…") : t("See my estimate")}</Button></div>
  </form>;
}

/** Accept or decline a proposal from its link. */
export function SolarAnswerForm({ token }: { token: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<SolarState, FormData>(answerSolarProposal.bind(null, token), {});
  if (state.saved) return <Message state={state} />;
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("Your full name")}<input name="name" maxLength={191} autoComplete="name" aria-invalid={Boolean(state.fields?.name)} /></label>
      <label className="field">{t("Email")}<input name="email" type="email" maxLength={191} autoComplete="email" aria-invalid={Boolean(state.fields?.email)} /></label>
      <label className="field">{t("Phone (optional)")}<input name="phone" type="tel" maxLength={50} autoComplete="tel" /></label>
    </div>
    <p className="muted">{t("Accepting tells us to go ahead and prepare your contract. Nothing is charged now.")}</p>
    <Message state={state} />
    <div className="form-actions">
      <Button variant="primary" name="decision" value="accept" disabled={pending}><Check size={16} aria-hidden="true" />{t("Accept the proposal")}</Button>
      <Button variant="ghost" name="decision" value="decline" disabled={pending} formNoValidate><X size={16} aria-hidden="true" />{t("No thanks")}</Button>
    </div>
  </form>;
}

export function SolarPublicComment({ token }: { token: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<SolarState, FormData>(commentOnPublicSolarProposal.bind(null, token), {});
  return <form action={action} key={state.stamp} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("Your name")}<input name="name" required maxLength={191} autoComplete="name" /></label>
      <label className="field">{t("Email (optional)")}<input name="email" type="email" maxLength={191} autoComplete="email" /></label>
    </div>
    <label className="field">{t("Question or comment")}<textarea name="body" required rows={3} maxLength={2000} /></label>
    <Message state={state} />
    <div className="form-actions"><Button disabled={pending}><Send size={16} aria-hidden="true" />{pending ? t("Sending…") : t("Send")}</Button></div>
  </form>;
}
