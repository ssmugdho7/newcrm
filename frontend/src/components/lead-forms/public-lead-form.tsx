"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { submitLeadForm } from "@/lib/lead-form-actions";
import type { PublicLeadForm } from "@/lib/lead-forms";

const inputTypes: Record<string, string> = { email: "email", phone: "tel", website: "url" };
const autoComplete: Record<string, string> = {
  name: "name", email: "email", phone: "tel", company: "organization", title: "organization-title", website: "url",
  address: "street-address", city: "address-level2", state: "address-level1", zip: "postal-code", country: "country-name",
};

export function PublicLeadFormFields({ formKey, form }: { formKey: string; form: PublicLeadForm }) {
  const [state, action, pending] = useActionState(submitLeadForm.bind(null, formKey), {});
  if (state.saved) return <p className="notice success" role="status">{state.message}</p>;
  const error = (name: string) => state.fields?.[name]?.[0];
  const field = (name: string, label: string, required: boolean) => <label className="field" key={name}>{label}{required ? "" : " (optional)"}
    {name === "description"
      ? <textarea name={name} rows={5} maxLength={5000} required={required} aria-invalid={Boolean(error(name))} />
      : <input name={name} type={inputTypes[name] ?? "text"} required={required} maxLength={name === "address" ? 1000 : 255} autoComplete={autoComplete[name]} aria-invalid={Boolean(error(name))} />}
    {error(name) && <small className="field-error">{error(name)}</small>}
  </label>;
  return <form action={action} className="form-stack" noValidate={false}>
    {field("name", "Your name", true)}
    {form.fields.map((item) => field(item.name, item.label, item.required))}
    {/* Hidden from people; bots that fill every field are dropped. */}
    <div aria-hidden="true" className="visually-hidden"><label>Company website<input name="company_website" tabIndex={-1} autoComplete="off" /></label></div>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div><Button variant="primary" disabled={pending}>{pending ? "Sending…" : form.submit_label}</Button></div>
  </form>;
}
