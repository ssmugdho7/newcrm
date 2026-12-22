"use client";
import { useActionState } from "react";
import { Button, Panel } from "@/components/ui";
import { savePhoneSettings, type PhoneState } from "@/lib/phone-actions";
import type { PhoneSettings } from "@/lib/phone";
import { useT } from "@/components/i18n-provider";

export function PhoneSettingsForm({ settings }: { settings: PhoneSettings }) {
  const t = useT();
  const [state, action, pending] = useActionState<PhoneState, FormData>(savePhoneSettings.bind(null, settings.triggers.map((trigger) => trigger.key)), {});
  const error = (name: string) => state.fields?.[name]?.[0];
  return <form action={action} className="form-stack phone-settings">
    <Panel className="lead-form">
      <h2>{t("Incoming calls")}</h2>
      <p className="muted">{t("Callers hear the greeting, then these people's enabled browser phones ring together. If nobody answers, the caller can leave a voicemail.")}</p>
      <fieldset className="permission-grid">
        <legend>{t("Ring these people")}</legend>
        {settings.staff.map((person) => <label key={person.id} className="permission-option">
          <input type="checkbox" name="ring_user_ids" value={person.id} defaultChecked={settings.ring_user_ids.includes(person.id)} />
          <span><strong>{person.name}</strong><small>{t("Enable Browser phone in the CRM to receive calls")}</small></span>
        </label>)}
      </fieldset>
      {error("ring_user_ids") && <small className="field-error">{t(error("ring_user_ids"))}</small>}
      <div className="form-grid">
        <label className="field">{t("Greeting")}<textarea name="greeting" rows={2} maxLength={500} defaultValue={settings.greeting} /><small className="field-hint">{t("Read aloud to callers. Leave empty for none.")}</small></label>
        <label className="field">{t("Ring for (seconds)")}<input name="ring_seconds" type="number" min={10} max={60} required defaultValue={settings.ring_seconds} /></label>
      </div>
      <label className="checkbox-row"><input type="checkbox" name="voicemail" defaultChecked={settings.voicemail} /> {t("Take a voicemail when nobody answers")}</label>
      <label className="field">{t("Voicemail message")}<textarea name="voicemail_prompt" rows={2} maxLength={500} defaultValue={settings.voicemail_prompt} /></label>
      <label className="checkbox-row"><input type="checkbox" name="record_calls" defaultChecked={settings.record_calls} /> {t("Record answered calls (incoming and placed from the CRM)")}</label>
      <small className="field-hint">{t("Some states need everyone on a call to agree to a recording. Say so in the greeting if you turn this on.")}</small>
    </Panel>
    <Panel className="lead-form">
      <h2>{t("Direct lines")}</h2>
      <p className="muted">{t("A Twilio number of a person's own. Calls to it ring only that person's browser phone, without the greeting, then go to voicemail. Leave empty for none.")}</p>
      <div className="direct-lines">{settings.staff.map((person) => <label key={person.id} className="field">{person.name}
        <input name={`direct_${person.id}`} type="tel" inputMode="tel" maxLength={30} defaultValue={person.direct_number ?? ""} placeholder="(555) 123-4567"
          aria-invalid={Boolean(error(`direct_numbers.${person.id}`))} />
        {error(`direct_numbers.${person.id}`) && <small className="field-error">{t(error(`direct_numbers.${person.id}`))}</small>}
      </label>)}</div>
      {error("direct_numbers") && <small className="field-error">{t(error("direct_numbers"))}</small>}
    </Panel>
    <Panel className="lead-form">
      <h2>{t("Call results")}</h2>
      <label className="field">{t("Results staff choose after a call")}<textarea name="dispositions" rows={8} required defaultValue={settings.dispositions.join("\n")} aria-describedby="dispositions-hint" /></label>
      <small id="dispositions-hint" className="field-hint">{t("One per line, up to 40.")}</small>
      {error("dispositions") && <small className="field-error">{t(error("dispositions"))}</small>}
    </Panel>
    <Panel className="lead-form">
      <h2>{t("Automatic texts")}</h2>
      <p className="muted">{t("Sent to contacts who get the matching email and have a phone number. Words in braces are filled in. Numbers that replied STOP are skipped.")}</p>
      <ul className="phone-triggers">{settings.triggers.map((trigger) => <li key={trigger.key}>
        <label className="checkbox-row"><input type="checkbox" name={`text_${trigger.key}_enabled`} defaultChecked={settings.texts[trigger.key]?.enabled} /> <strong>{t(trigger.label)}</strong></label>
        <small className="muted">{t(trigger.description)}</small>
        <label className="field"><span className="visually-hidden">{t("{label} text", { label: t(trigger.label) })}</span>
          <textarea name={`text_${trigger.key}_body`} rows={3} maxLength={640} required defaultValue={settings.texts[trigger.key]?.body ?? trigger.body} /></label>
        <small className="field-hint">{t("Fields: {fields}", { fields: trigger.fields.map((field) => `{${field}}`).join(" ") })}</small>
      </li>)}</ul>
    </Panel>
    {state.message && <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions"><Button type="submit" variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save phone settings")}</Button></div>
  </form>;
}
