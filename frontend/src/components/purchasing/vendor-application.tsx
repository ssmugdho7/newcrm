"use client";
import { useActionState } from "react";
import { Check, X } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { reviewVendorApplication, submitVendorApplication } from "@/lib/purchasing-actions";
import type { Vendor } from "@/lib/purchasing";

/** The public application. Field names match the vendor record so staff see the same details. */
export function VendorApplicationForm() {
  const [state, action, pending] = useActionState(submitVendorApplication, {});
  if (state.saved) return <p className="notice success" role="status">{state.message}</p>;
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">Company name<input name="name" required maxLength={160} autoComplete="organization" />{error("name")}</label>
      <label className="field">Trade<input name="trade" required maxLength={80} placeholder="Roofing, plumbing, drywall…" />{error("trade")}</label>
    </div>
    <div className="form-grid">
      <label className="field">Your name<input name="contact_name" required maxLength={120} autoComplete="name" />{error("contact_name")}</label>
      <label className="field">Email<input name="email" type="email" required maxLength={254} autoComplete="email" />{error("email")}</label>
      <label className="field">Phone<input name="phone" type="tel" required maxLength={50} autoComplete="tel" />{error("phone")}</label>
    </div>
    <div className="form-grid">
      <label className="field">License number (optional)<input name="license_number" maxLength={80} />{error("license_number")}</label>
      <label className="field">Insurance expires (optional)<input name="insurance_expires_on" type="date" />{error("insurance_expires_on")}</label>
      <label className="field">Website (optional)<input name="website" type="url" maxLength={255} placeholder="https://" autoComplete="url" />{error("website")}</label>
    </div>
    <label className="field">Business address (optional)<textarea name="address" rows={2} maxLength={500} autoComplete="street-address" />{error("address")}</label>
    <label className="field">About your work (optional)<textarea name="about" rows={4} maxLength={3000} placeholder="Years in business, crew size, areas you cover" />{error("about")}</label>
    <label className="field">Certificate of insurance (optional)<input name="certificate" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" />
      <small className="field-hint">PDF or photo, up to 5 MB.</small>{error("certificate")}</label>
    {/* Hidden from people; bots that fill every field are dropped. */}
    <div aria-hidden="true" className="visually-hidden"><label>Company fax<input name="company_fax" tabIndex={-1} autoComplete="off" /></label></div>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div><Button variant="primary" disabled={pending}>{pending ? "Sending…" : "Send application"}</Button></div>
  </form>;
}

function Decide({ vendor, decision }: { vendor: Vendor; decision: "approve" | "reject" }) {
  const [state, action, pending] = useActionState(reviewVendorApplication.bind(null, vendor.id, decision), {});
  return <form action={action} className="sales-publish">
    <Button variant={decision === "approve" ? "primary" : "secondary"} disabled={pending}>
      {decision === "approve" ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}{pending ? "Saving…" : decision === "approve" ? "Approve" : "Reject"}</Button>
    {state.message && !state.saved && <p role="alert" className="field-error">{state.message}</p>}
  </form>;
}

/** Shown on a vendor who applied through the public form. */
export function ApplicationReview({ vendor, editable }: { vendor: Vendor; editable: boolean }) {
  if (!vendor.application_status) return null;
  const applied = vendor.applied_at ? new Date(vendor.applied_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : null;
  const text = { pending: "applied and is waiting for review.", approved: "applied and was approved.", rejected: "applied and was rejected." }[vendor.application_status];
  return <Panel><h2>Application</h2>
    <p>{vendor.name} {text}{applied ? ` Applied ${applied}.` : ""}</p>
    {vendor.application_status === "pending" && <p className="muted">Check their licence and insurance documents below before approving. Approving makes them an active subcontractor you can order from.</p>}
    {editable && <div className="sales-controls">
      {vendor.application_status !== "approved" && <Decide vendor={vendor} decision="approve" />}
      {vendor.application_status !== "rejected" && <Decide vendor={vendor} decision="reject" />}
    </div>}
  </Panel>;
}
