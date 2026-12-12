"use client";

import { useActionState } from "react";
import { RotateCcw, Upload } from "lucide-react";
import { Button } from "@/components/ui";
import { changeCustomerSharing, restoreCustomerFile, uploadCustomerFile } from "@/lib/customer-file-actions";
import type { CustomerFileState } from "@/lib/customer-files";
import { useUploadTypes } from "@/components/upload-types-context";
import styles from "./files.module.css";

function Feedback({ state }: { state: CustomerFileState }) {
  return state.message ? <p className="field-error" role="alert">{state.message}</p> : null;
}

export function UploadFileForm({ accountId = null }: { accountId?: number | null }) {
  const [state, action, pending] = useActionState(uploadCustomerFile.bind(null, accountId), {});
  const { accept, hint } = useUploadTypes();
  return <form action={action} className={styles.uploadForm}>
    <label className="field">Choose a file
      <input type="file" name="file" accept={accept} required aria-describedby="file-types" />
    </label>
    <p id="file-types" className={styles.muted}>{hint}</p>
    {accountId !== null && <label className={styles.checkbox}><input type="checkbox" name="customer_visible" value="yes" /> Share with this customer account</label>}
    <Feedback state={state} />
    {state.saved && <p className="notice success" role="status">File uploaded.</p>}
    <div><Button variant="primary" disabled={pending}><Upload size={16} /> {pending ? "Uploading…" : "Upload file"}</Button></div>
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
  return <form action={action}>
    <Button size="compact" aria-label={`Restore ${name}`} disabled={pending}><RotateCcw size={15} /> {pending ? "Restoring…" : "Restore"}</Button>
    <Feedback state={state} />
  </form>;
}
