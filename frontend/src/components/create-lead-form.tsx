"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { Button, buttonClass } from "./ui";
import { createLead } from "@/lib/actions";
import type { StaffMember } from "@/lib/crm";
import type { LeadCatalog } from "@/lib/leads";
import { LeadDetailFields } from "./lead-detail-fields";
import { useT } from "@/components/i18n-provider";

export function CreateLeadForm({ staff, catalog }: { staff: StaffMember[]; catalog: LeadCatalog }) {
  const t = useT();
  const [state, action, pending] = useActionState(createLead, {});
  const [values, setValues] = useState({ name: "", email: "", phone: "", status: catalog.statuses[0]?.key ?? "new", source: catalog.sources[0]?.key ?? "referral" });
  const [assignees, setAssignees] = useState<number[]>([]);
  function control(name: keyof typeof values) {
    return {
      value: values[name],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setValues({ ...values, [name]: event.target.value }),
      "aria-invalid": Boolean(state.fields?.[name]),
      "aria-describedby": state.fields?.[name] ? `error-${name}` : undefined,
    };
  }
  function error(name: string) {
    const message = state.fields?.[name]?.[0];
    return message && <small className="field-error" id={`error-${name}`}>{t(message)}</small>;
  }

  return <form className="panel lead-form" action={action}>
    <h2>{t("Contact details")}</h2>
    <div className="form-grid">
      <label className="field field-wide">{t("Full name")} <span className="required">{t("(required)")}</span><input name="name" required maxLength={160} autoComplete="name" {...control("name")} />{error("name")}</label>
      <label className="field">{t("Email address")}<input name="email" type="email" maxLength={254} autoComplete="email" {...control("email")} />{error("email")}</label>
      <label className="field">{t("Phone number")}<input name="phone" type="tel" maxLength={40} autoComplete="tel" {...control("phone")} />{error("phone")}</label>
    </div>
    <h2>{t("Pipeline details")}</h2>
    <div className="form-grid">
      <div className="field"><label htmlFor="lead-status">{t("Status")}</label><select id="lead-status" name="status" {...control("status")}>{catalog.statuses.map((option) => <option value={option.key} key={option.key}>{option.name}</option>)}</select>{error("status")}</div>
      <div className="field"><label htmlFor="lead-source">{t("Source")}</label><select id="lead-source" name="source" {...control("source")}>{catalog.sources.map((option) => <option value={option.key} key={option.key}>{option.name}</option>)}</select>{error("source")}</div>
    </div>
    <h2>{t("Company and project")}</h2>
    <LeadDetailFields errors={state.fields} />
    <fieldset className="staff-picker">
      <legend>{t("Assigned staff")}</legend>
      <p>{t("Select one or more staff members, or leave the lead unassigned.")}</p>
      <div className="staff-options">{staff.map((member) =>
        <label className="staff-option" key={member.id}><input type="checkbox" name="assignee_ids" value={member.id}
          checked={assignees.includes(member.id)} onChange={(event) => setAssignees(event.target.checked ? [...assignees, member.id] : assignees.filter((id) => id !== member.id))} />
          {member.name}</label>
      )}</div>
      {error("assignee_ids")}
      {Object.keys(state.fields ?? {}).filter((name) => name.startsWith("assignee_ids.")).map((name) => <div key={name}>{error(name)}</div>)}
    </fieldset>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Link className={buttonClass()} href="/admin/leads">{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}><Plus size={17} /> {pending ? t("Creating…") : t("Create lead")}</Button></div>
  </form>;
}
