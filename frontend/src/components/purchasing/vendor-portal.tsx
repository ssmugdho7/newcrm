"use client";
import { useActionState } from "react";
import { Link2, Mail, Upload, X } from "lucide-react";
import { FileField } from "@/components/file-field";
import { Button, Panel } from "@/components/ui";
import { CopyLink } from "@/components/purchasing/vendor-contract-forms";
import { megabytes } from "@/lib/files";
import { updateVendorPortal, uploadPortalDocument, type PurchasingState } from "@/lib/purchasing-actions";
import type { Vendor } from "@/lib/purchasing";
import { useT } from "@/components/i18n-provider";
import { intlLocale } from "@/lib/i18n";

function Step({ vendor, action, label, icon, variant = "secondary" }: { vendor: Vendor; action: "enable" | "disable" | "email"; label: string; icon: React.ReactNode; variant?: "primary" | "secondary" }) {
  const t = useT();
  const [state, submit, pending] = useActionState(updateVendorPortal.bind(null, vendor.id, action), {});
  return <form action={submit} className="sales-publish">
    <Button variant={variant} disabled={pending}>{icon}{pending ? t("Working…") : label}</Button>
    {state.message && <p role={state.saved ? "status" : "alert"} className={state.saved ? "field-hint" : "field-error"}>{t(state.message)}</p>}
  </form>;
}

/** Staff controls for the vendor's private portal link. */
export function VendorPortalPanel({ vendor }: { vendor: Vendor }) {
  const t = useT();
  if (!vendor.active) return null;
  const emailed = vendor.portal_emailed_at ? new Date(vendor.portal_emailed_at).toLocaleDateString(intlLocale(t.locale), { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : null;
  return <Panel className="vendor-portal"><h2><Link2 size={18} aria-hidden="true" /> {t("Vendor portal")}</h2>
    <p className="muted">{t("A private page where {name} sees their orders, subcontracts and bills with you, and sends documents such as insurance certificates. No account needed.", { name: vendor.name })}</p>
    {vendor.portal_link && <CopyLink path={vendor.portal_link} label={t("Portal link")} />}
    {vendor.portal_link && emailed && <p className="field-hint">{t("Emailed to")} {vendor.email} {t("on {emailed}.", { emailed })}</p>}
    <div className="sales-controls">
      {vendor.email && <Step vendor={vendor} action="email" variant="primary" label={vendor.portal_emailed_at ? t("Email the link again") : t("Email the portal link")} icon={<Mail size={16} aria-hidden="true" />} />}
      {!vendor.portal_link && <Step vendor={vendor} action="enable" label={t("Create link")} icon={<Link2 size={16} aria-hidden="true" />} />}
      {vendor.portal_link && <Step vendor={vendor} action="disable" label={t("Turn off")} icon={<X size={16} aria-hidden="true" />} />}
    </div>
  </Panel>;
}

/** On the vendor's own portal page: send a document. */
export function PortalUpload({ id, hash }: { id: number; hash: string }) {
  const t = useT();
  const [state, action, pending] = useActionState<PurchasingState, FormData>(uploadPortalDocument.bind(null, id, hash), {});
  return <form action={action} className="form-stack" key={state.saved ? state.message : "form"}>
    <div className="form-grid">
      <label className="field">{t("What is it?")}<select name="kind" defaultValue="insurance">
        <option value="insurance">{t("Certificate of insurance")}</option><option value="w9">{t("W-9")}</option><option value="license">{t("Licence")}</option><option value="other">{t("Something else")}</option></select></label>
      <label className="field">{t("Insurance expires (for a certificate)")}<input type="date" name="insurance_expires_on" /></label>
    </div>
    <FileField name="file" label={t("File")} required accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" maxBytes={megabytes(5)} keep={!state.saved}
      hint={t("PDF, photo or Word file, up to 5 MB.")} error={state.fields?.file && <small className="field-error">{t(state.fields.file[0])}</small>} />
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div><Button variant="primary" disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? t("Sending…") : t("Send document")}</Button></div>
  </form>;
}
