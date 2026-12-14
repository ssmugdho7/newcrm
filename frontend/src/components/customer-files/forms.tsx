"use client";

import { useActionState } from "react";
import { RotateCcw, Upload } from "lucide-react";
import { Button } from "@/components/ui";
import { changeCustomerSharing, restoreCustomerFile, uploadCustomerFile } from "@/lib/customer-file-actions";
import type { CustomerFileState } from "@/lib/customer-files";
import { useUploadTypes } from "@/components/upload-types-context";
import styles from "./files.module.css";
import { useT } from "@/components/i18n-provider";

function Feedback({ state }: { state: CustomerFileState }) {
  return state.message ? <p className="field-error" role="alert">{state.message}</p> : null;
}

export function UploadFileForm({ accountId = null }: { accountId?: number | null }) {
  const [state, action, pending] = useActionState(uploadCustomerFile.bind(null, accountId), {});
  const { accept, hint } = useUploadTypes();
  const t = useT();
  return <form action={action} className={styles.uploadForm}>
    <label className="field">{t("Choose a file")}
      <input type="file" name="file" accept={accept} required aria-describedby="file-types" />
    </label>
    <p id="file-types" className={styles.muted}>{t.locale === "es" ? hint.replace(/^Allowed:/, "Permitidos:").replace(/up to/, "hasta") : hint}</p>
    {accountId !== null && <label className={styles.checkbox}><input type="checkbox" name="customer_visible" value="yes" /> Share with this customer account</label>}
    <Feedback state={state} />
    {state.saved && <p className="notice success" role="status">{t("File uploaded.")}</p>}
    <div><Button variant="primary" disabled={pending}><Upload size={16} /> {pending ? t("Uploading…") : t("Upload file")}</Button></div>
  </form>;
}

export function ShareFileButton({ id, visible }: { id: number; visible: boolean }) {
  const [state, action, pending] = useActionState(changeCustomerSharing.bind(null, id, !visible), {});
  return <form action={action}>
    <Button size="compact" disabled={pending}>{pending ? "Saving…" : visible ? "Stop sharing" : "Share with customer"}</Button>
    <Feedback state={state} />
  </form>;
}

export function RestoreFileButton({ id, name }: { id: number; name: string }) {
  const [state, action, pending] = useActionState(restoreCustomerFile.bind(null, id), {});
  const t = useT();
  return <form action={action}>
    <Button size="compact" aria-label={t("Restore {name}", { name })} disabled={pending}><RotateCcw size={15} /> {pending ? t("Restoring…") : t("Restore")}</Button>
    <Feedback state={state} />
  </form>;
}
