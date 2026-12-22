"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteVendor, deleteVendorFile, saveVendor, uploadVendorFile } from "@/lib/purchasing-actions";
import { vendorTypeLabels, type Vendor, type VendorFile, type VendorType } from "@/lib/purchasing";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";

export function VendorForm({ vendor }: { vendor?: Vendor }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveVendor.bind(null, vendor?.id ?? null), {});
  const [type, setType] = useState<VendorType>(vendor?.type ?? "subcontractor");
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <fieldset className="segmented-choice"><legend>{t("Type")}</legend>
      {(["subcontractor", "supplier"] as const).map((value) => <label key={value} className={type === value ? "selected" : ""}>
        <input type="radio" name="type" value={value} checked={type === value} onChange={() => setType(value)} />{t(vendorTypeLabels[value])}</label>)}
    </fieldset>
    <div className="form-grid">
      <label className="field">{t("Company name")}<input name="name" required maxLength={160} defaultValue={vendor?.name} placeholder={type === "subcontractor" ? t("Ace Roofing LLC") : t("ABC Supply")} />{error("name")}</label>
      <label className="field">{t("Trade")}<input name="trade" maxLength={80} defaultValue={vendor?.trade ?? ""} placeholder={type === "subcontractor" ? t("Roofing") : t("Lumber")} />{error("trade")}</label>
      <label className="field">{t("Contact name")}<input name="contact_name" maxLength={120} defaultValue={vendor?.contact_name ?? ""} />{error("contact_name")}</label>
      <label className="field">{t("Email")}<input type="email" name="email" maxLength={254} defaultValue={vendor?.email ?? ""} />{error("email")}</label>
      <label className="field">{t("Phone")}<input type="tel" name="phone" maxLength={50} defaultValue={vendor?.phone ?? ""} />{error("phone")}</label>
      <label className="field">{t("Website")}<input type="url" name="website" maxLength={255} defaultValue={vendor?.website ?? ""} placeholder="https://" />{error("website")}</label>
      <label className="field">{t("Licence number")}<input name="license_number" maxLength={80} defaultValue={vendor?.license_number ?? ""} />{error("license_number")}</label>
      <label className="field">{t("Insurance expires")}<input type="date" name="insurance_expires_on" defaultValue={vendor?.insurance_expires_on ?? ""} />{error("insurance_expires_on")}</label>
    </div>
    <label className="field">{t("Address")}<textarea name="address" rows={2} maxLength={500} defaultValue={vendor?.address ?? ""} />{error("address")}</label>
    <label className="field">{t("Notes")}<textarea name="notes" rows={3} maxLength={3000} defaultValue={vendor?.notes ?? ""} />{error("notes")}</label>
    <label className="checkbox-row"><input type="checkbox" name="active" defaultChecked={vendor?.active ?? true} /> {t("Active (can receive new orders)")}</label>
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div className="form-actions">
      {vendor && <DeleteDialog quiet label={t("Delete")} title={t("Delete this vendor?")} description={t("It moves to Trash with its order history. An administrator can restore it.")} action={deleteVendor.bind(null, vendor.id)} />}
      <Link className={buttonClass()} href="/admin/vendors">{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : vendor ? t("Save changes") : t("Add vendor")}</Button>
    </div>
  </form></Panel>;
}

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function VendorFiles({ vendor, files, editable }: { vendor: number; files: VendorFile[]; editable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(uploadVendorFile.bind(null, vendor), {});
  return <Panel className="vendor-files">
    <h2>{t("Documents")}</h2>
    <p className="field-hint">{t("Insurance certificates, W-9s and licences. Only staff with purchasing access can open them.")}</p>
    {files.length ? <ul className="vendor-file-list">{files.map((file) => <li key={file.id}>
      <a href={`/vendor-file/${vendor}/${file.id}`} className="vendor-file-name"><Download size={15} aria-hidden="true" />{file.name}</a>
      <small className="muted">{size(file.size)}</small>
      {editable && <DeleteDialog quiet label={t("Delete")} title={t("Delete {name}?", { name: file.name })} description={t("The file is removed for good. It can't be restored from Trash.")} action={deleteVendorFile.bind(null, vendor, file.id)} />}
    </li>)}</ul> : <p className="muted">{t("No documents yet.")}</p>}
    {editable && <form action={action} className="form-stack">
      <FileField label={t("Add a document")} name="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.doc,.docx" aria-describedby="vendor-file-types" />
      <small id="vendor-file-types" className="field-hint">{t("PDF, image, Word or text file. Up to 3 MB.")}</small>
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
      <div><Button disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? t("Uploading…") : t("Upload")}</Button></div>
    </form>}
  </Panel>;
}
