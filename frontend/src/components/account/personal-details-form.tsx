"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { Button, IconButton, Panel } from "@/components/ui";
import { savePersonalDetails } from "@/lib/personal-details-actions";
import { maritalLabels, maxChildren, socialFields, type Child, type PersonalDetails } from "@/lib/personal-details";
import { useT } from "@/components/i18n-provider";
import { todayInNewYork } from "@/lib/sales";

/** Date of birth, marital status, children and social links. `member` null edits your own. */
export function PersonalDetailsForm({ member, details, own }: { member: number | null; details: PersonalDetails | null; own: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(savePersonalDetails.bind(null, member), {});
  const [children, setChildren] = useState<(Child & { key: number })[]>(() => (details?.children ?? []).map((child, key) => ({ ...child, key })));
  const [nextKey, setNextKey] = useState(children.length);
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  const today = todayInNewYork();
  // Submitted by hand so a refused save keeps what was typed (a form action would reset the fields).
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };
  return <form onSubmit={submit}>
    <input type="hidden" name="revision" value={details?.revision ?? ""} />
    <Panel className="lead-form"><div className="form-stack">
      <div>
        <h2>{t("Personal details")}</h2>
        <p className="field-hint">{own ? t("Only you, HR and administrators can see these.") : t("Visible to this person, HR and administrators.")}</p>
      </div>
      <div className="form-grid">
        <label className="field">{t("Date of birth")}<input type="date" name="birth_date" max={today} defaultValue={details?.birth_date ?? ""} />{error("birth_date")}</label>
        {/* Labelled by id, not by wrapping, so the option names don't become part of the label. */}
        <div className="field"><label htmlFor={`marital-${member ?? "own"}`}>{t("Marital status")}</label><select id={`marital-${member ?? "own"}`} name="marital_status" defaultValue={details?.marital_status ?? ""}>
          <option value="">{t("Not given")}</option>
          {Object.entries(maritalLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select>{error("marital_status")}</div>
      </div>
      <fieldset className="children-fieldset">
        <legend>{t("Children")}</legend>
        {children.length === 0 && <p className="field-hint">{t("None listed.")}</p>}
        {children.map((child, index) => <div key={child.key} className="child-row">
          <label className="field">{t("Name")}<input name="child_name" maxLength={80} defaultValue={child.name ?? ""} autoComplete="off" />{error(`children.${index}.name`)}</label>
          <label className="field">{t("Date of birth")}<input type="date" name="child_birth_date" max={today} defaultValue={child.birth_date ?? ""} />{error(`children.${index}.birth_date`)}</label>
          <IconButton type="button" aria-label={t("Remove child {index}", { index: index + 1 })} onClick={() => setChildren(children.filter((row) => row.key !== child.key))}><X size={16} /></IconButton>
        </div>)}
        {error("children")}
        {children.length < maxChildren && <div><Button type="button" size="compact" onClick={() => { setChildren([...children, { name: null, birth_date: null, key: nextKey }]); setNextKey(nextKey + 1); }}>
          <Plus size={15} aria-hidden="true" /> {t("Add a child")}
        </Button></div>}
      </fieldset>
      <div className="form-grid">
        {socialFields.map(([name, label, example]) => <label className="field" key={name}>{t(label)}
          <input type="text" name={name} maxLength={255} inputMode="url" defaultValue={details?.[name] ?? ""} placeholder={t(example)} autoComplete="off" />
          {details?.[name] && <small className="field-hint"><a href={details[name]!} target="_blank" rel="noopener noreferrer nofollow">{t("Open profile")}</a></small>}
          {error(name)}
        </label>)}
      </div>
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
      <div className="form-actions"><Button variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Update personal details")}</Button></div>
    </div></Panel>
  </form>;
}
