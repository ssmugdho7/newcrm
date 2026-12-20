"use client";
import { useActionState } from "react";
import { Link2, Mail, Upload, X } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { CopyLink } from "@/components/purchasing/vendor-contract-forms";
import { updateVendorPortal, uploadPortalDocument, type PurchasingState } from "@/lib/purchasing-actions";
import type { Vendor } from "@/lib/purchasing";

function Step({ vendor, action, label, icon, variant = "secondary" }: { vendor: Vendor; action: "enable" | "disable" | "email"; label: string; icon: React.ReactNode; variant?: "primary" | "secondary" }) {
  const [state, submit, pending] = useActionState(updateVendorPortal.bind(null, vendor.id, action), {});
  return <form action={submit} className="sales-publish">
    <Button variant={variant} disabled={pending}>{icon}{pending ? "Working…" : label}</Button>
    {state.message && <p role={state.saved ? "status" : "alert"} className={state.saved ? "field-hint" : "field-error"}>{state.message}</p>}
  </form>;
}

/** Staff controls for the vendor's private portal link. */
export function VendorPortalPanel({ vendor }: { vendor: Vendor }) {
  if (!vendor.active) return null;
  const emailed = vendor.portal_emailed_at ? new Date(vendor.portal_emailed_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : null;
  return <Panel className="vendor-portal"><h2><Link2 size={18} aria-hidden="true" /> Vendor portal</h2>
    <p className="muted">A private page where {vendor.name} sees their orders, subcontracts and bills with you, and sends documents such as insurance certificates. No account needed.</p>
    {vendor.portal_link && <CopyLink path={vendor.portal_link} label="Portal link" />}
    {vendor.portal_link && emailed && <p className="field-hint">Emailed to {vendor.email} on {emailed}.</p>}
    <div className="sales-controls">
      {vendor.email && <Step vendor={vendor} action="email" variant="primary" label={vendor.portal_emailed_at ? "Email the link again" : "Email the portal link"} icon={<Mail size={16} aria-hidden="true" />} />}
      {!vendor.portal_link && <Step vendor={vendor} action="enable" label="Create link" icon={<Link2 size={16} aria-hidden="true" />} />}
      {vendor.portal_link && <Step vendor={vendor} action="disable" label="Turn off" icon={<X size={16} aria-hidden="true" />} />}
    </div>
  </Panel>;
}

/** On the vendor's own portal page: send a document. */
export function PortalUpload({ id, hash }: { id: number; hash: string }) {
  const [state, action, pending] = useActionState<PurchasingState, FormData>(uploadPortalDocument.bind(null, id, hash), {});
  return <form action={action} className="form-stack" key={state.saved ? state.message : "form"}>
    <div className="form-grid">
      <label className="field">What is it?<select name="kind" defaultValue="insurance">
        <option value="insurance">Certificate of insurance</option><option value="w9">W-9</option><option value="license">Licence</option><option value="other">Something else</option></select></label>
      <label className="field">Insurance expires (for a certificate)<input type="date" name="insurance_expires_on" /></label>
    </div>
    <label className="field">File<input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx" /><small className="field-hint">PDF, photo or Word file, up to 5 MB.</small>
      {state.fields?.file && <small className="field-error">{state.fields.file[0]}</small>}</label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div><Button variant="primary" disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? "Sending…" : "Send document"}</Button></div>
  </form>;
}
