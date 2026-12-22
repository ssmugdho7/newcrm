"use client";

import { useActionState } from "react";
import { Upload } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button } from "@/components/ui";
import { deleteRecordFile, uploadRecordFile, type RecordFileType } from "@/lib/record-file-actions";

import { useUploadTypes } from "@/components/upload-types-context";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";

export function RecordFileUpload({ type, id, shareable }: { type: RecordFileType; id: number; shareable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(uploadRecordFile.bind(null, type, id), {});
  const hint = `record-file-types-${type}-${id}`;
  const { accept, hint: types } = useUploadTypes();
  return <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
    <FileField label={t("Add a file")} name="file" required accept={accept} aria-describedby={hint} />
    <small id={hint} className="field-hint">{types}</small>
    {shareable && <label className="checkbox-row"><input type="checkbox" name="customer_visible" /> {t("Share with the customer (shows in their Files)")}</label>}
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div><Button disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? t("Uploading…") : t("Upload")}</Button></div>
  </form>;
}

export function RecordFileDelete({ type, id, file, name }: { type: RecordFileType; id: number; file: number; name: string }) {
  const t = useT();
  return <DeleteDialog quiet label={t("Remove")} title={t("Remove {name}?", { name })} description={t("The file moves to Trash, where an administrator can restore it. If it was shared, the customer stops seeing it.")}
    action={deleteRecordFile.bind(null, type, id, file)} submitLabel={t("Remove file")} />;
}
