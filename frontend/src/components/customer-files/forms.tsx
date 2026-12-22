"use client";

import { useActionState, useState } from "react";
import { RotateCcw, Upload } from "lucide-react";
import { Button, buttonClass } from "@/components/ui";
import { addCustomerFileLink, changeCustomerSharing, restoreCustomerFile, uploadCustomerFile } from "@/lib/customer-file-actions";
import type { CustomerFile, CustomerFileState } from "@/lib/customer-files";
import { useUploadTypes } from "@/components/upload-types-context";
import styles from "./files.module.css";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";

function Feedback({ state }: { state: CustomerFileState }) {
  const t = useT();
  return state.message ? <p className="field-error" role="alert">{t(state.message)}</p> : null;
}

export function UploadFileForm({ accountId = null }: { accountId?: number | null }) {
  const [state, action, pending] = useActionState(uploadCustomerFile.bind(null, accountId), {});
  const { accept, hint } = useUploadTypes();
  const t = useT();
  return <form action={action} className={styles.uploadForm}>
    <FileField label={t("Choose a file")} name="file" accept={accept} required aria-describedby="file-types" />
    <p id="file-types" className={styles.muted}>{t.locale === "es" ? hint.replace(/^Allowed:/, "Permitidos:").replace(/up to/, "hasta") : hint}</p>
    {accountId !== null && <label className={styles.checkbox}><input type="checkbox" name="customer_visible" value="yes" /> {t("Share with this customer account")}</label>}
    <Feedback state={state} />
    {state.saved && <p className="notice success" role="status">{t("File uploaded.")}</p>}
    <div><Button variant="primary" disabled={pending}><Upload size={16} /> {pending ? t("Uploading…") : t("Upload file")}</Button></div>
  </form>;
}

export function AddLinkForm({ accountId }: { accountId: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(addCustomerFileLink.bind(null, accountId), {});
  return <details className={styles.linkForm} open={Boolean(state.message) || undefined}>
    <summary>{t("Add a Dropbox or Google Drive link")}</summary>
    <form action={action} className={styles.uploadForm}>
      <label className="field">{t("Name")}<input name="name" required maxLength={180} placeholder={t("Kitchen plans")} autoComplete="off" /></label>
      <label className="field">{t("Link")}<input name="link_url" type="url" required maxLength={2048} placeholder="https://www.dropbox.com/…" autoComplete="off" aria-describedby="link-hint" /></label>
      <p id="link-hint" className={styles.muted}>{t("The file stays in Dropbox or Drive. Check there that the customer is allowed to open it.")}</p>
      <label className={styles.checkbox}><input type="checkbox" name="customer_visible" value="yes" /> {t("Share with this customer account")}</label>
      <Feedback state={state} />
      {state.saved && <p className="notice success" role="status">{t("Link added.")}</p>}
      <div><Button disabled={pending}>{pending ? t("Adding…") : t("Add link")}</Button></div>
    </form>
  </details>;
}

/** Who at the customer sees a file: nobody, everyone, or the contacts ticked here. */
export function ShareFileForm({ file }: { file: CustomerFile }) {
  const t = useT();
  const [state, action, pending] = useActionState(changeCustomerSharing.bind(null, file.id), {});
  const contacts = file.contacts ?? [];
  const [who, setWho] = useState(file.customer_visible ? "everyone" : file.shared_with?.length ? "some" : "nobody");
  return <details className={styles.share}>
    <summary className={buttonClass({ size: "compact" })} aria-label={t("Sharing for {name}", { name: file.name })}>{t("Sharing")}</summary>
    <form action={action} className={styles.shareForm}>
      <fieldset className="checkbox-group"><legend>{t("Who can see it in the portal?")}</legend>
        <label className={styles.checkbox}><input type="radio" name="who" value="nobody" checked={who === "nobody"} onChange={() => setWho("nobody")} /> {file.customer_upload ? t("Only the person who uploaded it") : t("Nobody, staff only")}</label>
        <label className={styles.checkbox}><input type="radio" name="who" value="everyone" checked={who === "everyone"} onChange={() => setWho("everyone")} /> {t("Everyone at this customer")}</label>
        {contacts.length > 0 && <label className={styles.checkbox}><input type="radio" name="who" value="some" checked={who === "some"} onChange={() => setWho("some")} /> {t("Only some contacts")}</label>}
      </fieldset>
      {who === "some" && <fieldset className={`checkbox-group ${styles.contacts}`}><legend>{t("Contacts")}</legend>
        {contacts.map((contact) => <label key={contact.id} className={styles.checkbox}><input type="checkbox" name="contact" value={contact.id} defaultChecked={file.shared_with?.includes(contact.id)} /> {contact.name}</label>)}
      </fieldset>}
      <Feedback state={state} />
      <div><Button size="compact" variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save sharing")}</Button></div>
    </form>
  </details>;
}

export function RestoreFileButton({ id, name }: { id: number; name: string }) {
  const [state, action, pending] = useActionState(restoreCustomerFile.bind(null, id), {});
  const t = useT();
  return <form action={action}>
    <Button size="compact" aria-label={t("Restore {name}", { name })} disabled={pending}><RotateCcw size={15} /> {pending ? t("Restoring…") : t("Restore")}</Button>
    <Feedback state={state} />
  </form>;
}
