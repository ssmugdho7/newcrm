"use client";
import Link from "@/platform/link";
import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { Button, buttonClass } from "./ui";
import { createLead } from "@/lib/actions";
import type { StaffMember } from "@/lib/crm";
import { listError, PeoplePicker } from "@/components/people-picker";
import type { LeadCatalog } from "@/lib/leads";
import { listChoices } from "@/lib/managed-lists";
import { LeadDetailFields } from "./lead-detail-fields";
import { ManagedField } from "@/components/lists/managed-field";
import { useT } from "@/components/i18n-provider";

export function CreateLeadForm({ staff, catalog }: { staff: StaffMember[]; catalog: LeadCatalog }) {
  const t = useT();
  const [state, action, pending] = useActionState(createLead, {});
  const [values, setValues] = useState({ name: "", email: "", phone: "" });
  function control(name: keyof typeof values) {
    return {
      value: values[name],
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => setValues({ ...values, [name]: event.target.value }),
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
      <ManagedField list="lead-statuses" id="lead-status" label={t("Status")} name="status" options={listChoices(catalog.statuses)} start={catalog.statuses[0]?.key ?? "new"} invalid={Boolean(state.fields?.status)} describedBy={state.fields?.status ? "error-status" : undefined}>{error("status")}</ManagedField>
      <ManagedField list="lead-sources" id="lead-source" label={t("Source")} name="source" options={listChoices(catalog.sources)} start={catalog.sources[0]?.key ?? "referral"} invalid={Boolean(state.fields?.source)} describedBy={state.fields?.source ? "error-source" : undefined}>{error("source")}</ManagedField>
    </div>
    <h2>{t("Company and project")}</h2>
    <LeadDetailFields errors={state.fields} />
    <PeoplePicker name="assignee_ids" legend={t("Assigned staff")} options={staff} error={listError(state.fields, "assignee_ids")}
      hint={t("Select one or more staff members, or leave the lead unassigned.")} />
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Link className={buttonClass()} href="/admin/leads">{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}><Plus size={17} /> {pending ? t("Creating…") : t("Create lead")}</Button></div>
  </form>;
}
