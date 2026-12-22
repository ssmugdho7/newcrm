"use client";
import { useActionState } from "react";
import { Check, X } from "lucide-react";
import { FileField } from "@/components/file-field";
import { Button, Panel } from "@/components/ui";
import { megabytes } from "@/lib/files";
import { reviewVendorApplication, submitVendorApplication } from "@/lib/purchasing-actions";
import type { Vendor } from "@/lib/purchasing";
import { useT } from "@/components/i18n-provider";
import { intlLocale } from "@/lib/i18n";

/** The public application. Field names match the vendor record so staff see the same details. */
export function VendorApplicationForm() {
  const t = useT();
  const [state, action, pending] = useActionState(submitVendorApplication, {});
  if (state.saved) return <p className="notice success" role="status">{t(state.message ?? "")}</p>;
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  return <form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field">{t("Company name")}<input name="name" required maxLength={160} autoComplete="organization" />{error("name")}</label>
      <label className="field">{t("Trade")}<input name="trade" required maxLength={80} placeholder={t("Roofing, plumbing, drywall…")} />{error("trade")}</label>
    </div>
    <div className="form-grid">
      <label className="field">{t("Your name")}<input name="contact_name" required maxLength={120} autoComplete="name" />{error("contact_name")}</label>
      <label className="field">{t("Email")}<input name="email" type="email" required maxLength={254} autoComplete="email" />{error("email")}</label>
      <label className="field">{t("Phone")}<input name="phone" type="tel" required maxLength={50} autoComplete="tel" />{error("phone")}</label>
    </div>
    <div className="form-grid">
      <label className="field">{t("License number (optional)")}<input name="license_number" maxLength={80} />{error("license_number")}</label>
      <label className="field">{t("Insurance expires (optional)")}<input name="insurance_expires_on" type="date" />{error("insurance_expires_on")}</label>
      <label className="field">{t("Website (optional)")}<input name="website" type="url" maxLength={255} placeholder="https://" autoComplete="url" />{error("website")}</label>
    </div>
    <label className="field">{t("Business address (optional)")}<textarea name="address" rows={2} maxLength={500} autoComplete="street-address" />{error("address")}</label>
    <label className="field">{t("About your work (optional)")}<textarea name="about" rows={4} maxLength={3000} placeholder={t("Years in business, crew size, areas you cover")} />{error("about")}</label>
    <FileField name="certificate" label={t("Certificate of insurance (optional)")} accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" maxBytes={megabytes(5)} keep
      hint={t("PDF or photo, up to 5 MB.")} error={error("certificate")} />
    {/* Hidden from people; bots that fill every field are dropped. */}
    <div aria-hidden="true" className="visually-hidden"><label>{t("Company fax")}<input name="company_fax" tabIndex={-1} autoComplete="off" /></label></div>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div><Button variant="primary" disabled={pending}>{pending ? t("Sending…") : t("Send application")}</Button></div>
  </form>;
}

function Decide({ vendor, decision }: { vendor: Vendor; decision: "approve" | "reject" }) {
  const t = useT();
  const [state, action, pending] = useActionState(reviewVendorApplication.bind(null, vendor.id, decision), {});
  return <form action={action} className="sales-publish">
    <Button variant={decision === "approve" ? "primary" : "secondary"} disabled={pending}>
      {decision === "approve" ? <Check size={16} aria-hidden="true" /> : <X size={16} aria-hidden="true" />}{pending ? t("Saving…") : decision === "approve" ? t("Approve") : t("Reject")}</Button>
    {state.message && !state.saved && <p role="alert" className="field-error">{t(state.message)}</p>}
  </form>;
}

/** Shown on a vendor who applied through the public form. */
export function ApplicationReview({ vendor, editable }: { vendor: Vendor; editable: boolean }) {
  const t = useT();
  if (!vendor.application_status) return null;
  const applied = vendor.applied_at ? new Date(vendor.applied_at).toLocaleDateString(intlLocale(t.locale), { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : null;
  const text = { pending: t("applied and is waiting for review."), approved: t("applied and was approved."), rejected: t("applied and was rejected.") }[vendor.application_status];
  return <Panel><h2>{t("Application")}</h2>
    <p>{vendor.name} {t(text)}{applied ? ` ${t("Applied {applied}.", { applied })}` : ""}</p>
    {vendor.application_status === "pending" && <p className="muted">{t("Check their licence and insurance documents below before approving. Approving makes them an active subcontractor you can order from.")}</p>}
    {editable && <div className="sales-controls">
      {vendor.application_status !== "approved" && <Decide vendor={vendor} decision="approve" />}
      {vendor.application_status !== "rejected" && <Decide vendor={vendor} decision="reject" />}
    </div>}
  </Panel>;
}
