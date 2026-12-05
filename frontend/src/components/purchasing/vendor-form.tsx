"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteVendor, deleteVendorFile, saveVendor, uploadVendorFile } from "@/lib/purchasing-actions";
import { vendorTypeLabels, type Vendor, type VendorFile, type VendorType } from "@/lib/purchasing";

export function VendorForm({ vendor }: { vendor?: Vendor }) {
  const [state, action, pending] = useActionState(saveVendor.bind(null, vendor?.id ?? null), {});
  const [type, setType] = useState<VendorType>(vendor?.type ?? "subcontractor");
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <fieldset className="segmented-choice"><legend>Type</legend>
      {(["subcontractor", "supplier"] as const).map((value) => <label key={value} className={type === value ? "selected" : ""}>
        <input type="radio" name="type" value={value} checked={type === value} onChange={() => setType(value)} />{vendorTypeLabels[value]}</label>)}
    </fieldset>
    <div className="form-grid">
      <label className="field">Company name<input name="name" required maxLength={160} defaultValue={vendor?.name} placeholder={type === "subcontractor" ? "Ace Roofing LLC" : "ABC Supply"} />{error("name")}</label>
      <label className="field">Trade<input name="trade" maxLength={80} defaultValue={vendor?.trade ?? ""} placeholder={type === "subcontractor" ? "Roofing" : "Lumber"} />{error("trade")}</label>
      <label className="field">Contact name<input name="contact_name" maxLength={120} defaultValue={vendor?.contact_name ?? ""} />{error("contact_name")}</label>
      <label className="field">Email<input type="email" name="email" maxLength={254} defaultValue={vendor?.email ?? ""} />{error("email")}</label>
      <label className="field">Phone<input type="tel" name="phone" maxLength={50} defaultValue={vendor?.phone ?? ""} />{error("phone")}</label>
      <label className="field">Website<input type="url" name="website" maxLength={255} defaultValue={vendor?.website ?? ""} placeholder="https://" />{error("website")}</label>
      <label className="field">Licence number<input name="license_number" maxLength={80} defaultValue={vendor?.license_number ?? ""} />{error("license_number")}</label>
      <label className="field">Insurance expires<input type="date" name="insurance_expires_on" defaultValue={vendor?.insurance_expires_on ?? ""} />{error("insurance_expires_on")}</label>
    </div>
    <label className="field">Address<textarea name="address" rows={2} maxLength={500} defaultValue={vendor?.address ?? ""} />{error("address")}</label>
    <label className="field">Notes<textarea name="notes" rows={3} maxLength={3000} defaultValue={vendor?.notes ?? ""} />{error("notes")}</label>
    <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={vendor?.active ?? true} /> Active (can receive new orders)</label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div className="form-actions">
      {vendor && <DeleteDialog quiet label="Delete" title="Delete this vendor?" description="It moves to Trash with its order history. An administrator can restore it." action={deleteVendor.bind(null, vendor.id)} />}
      <Link className={buttonClass()} href="/admin/vendors">Cancel</Link>
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : vendor ? "Save changes" : "Add vendor"}</Button>
    </div>
  </form></Panel>;
}

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function VendorFiles({ vendor, files, editable }: { vendor: number; files: VendorFile[]; editable: boolean }) {
  const [state, action, pending] = useActionState(uploadVendorFile.bind(null, vendor), {});
  return <Panel className="vendor-files">
    <h2>Documents</h2>
    <p className="field-hint">Insurance certificates, W-9s and licences. Only staff with purchasing access can open them.</p>
    {files.length ? <ul className="vendor-file-list">{files.map((file) => <li key={file.id}>
      <a href={`/vendor-file/${vendor}/${file.id}`} className="vendor-file-name"><Download size={15} aria-hidden="true" />{file.name}</a>
      <small className="muted">{size(file.size)}</small>
      {editable && <DeleteDialog quiet label="Delete" title={`Delete ${file.name}?`} description="The file is removed for good. It can't be restored from Trash." action={deleteVendorFile.bind(null, vendor, file.id)} />}
    </li>)}</ul> : <p className="muted">No documents yet.</p>}
    {editable && <form action={action} className="form-stack">
      <label className="field">Add a document<input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" aria-describedby="vendor-file-types" /></label>
      <small id="vendor-file-types" className="field-hint">PDF, image, Word or text file. Up to 3 MB.</small>
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
      <div><Button disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? "Uploading…" : "Upload"}</Button></div>
    </form>}
  </Panel>;
}
