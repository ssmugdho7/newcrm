"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import { Upload } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { FileField } from "@/components/file-field";
import { Button } from "@/components/ui";
import { fileLabels, type FileLabel } from "@/lib/agreements";
import { changeRecordFile, deleteRecordFile, uploadRecordFile, type RecordFileType } from "@/lib/record-file-actions";

import { useUploadTypes } from "@/components/upload-types-context";
import { useT } from "@/components/i18n-provider";

export function RecordFileUpload({ type, id, shareable }: { type: RecordFileType; id: number; shareable: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(uploadRecordFile.bind(null, type, id), {});
  const { accept, hint, maxBytes } = useUploadTypes();
  return <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
    <FileField name="file" label={t("Add a file")} required accept={accept} hint={hint} maxBytes={maxBytes} keep={!state.saved} />
    {type === "agreement" && <label className="field">{t("What is it?")}<select name="label"><LabelChoices /></select><small className="field-hint">{t("Shared files that say what they are go with the text: the customer sees them on the page where they sign.")}</small></label>}
    {shareable && <label className="checkbox-row"><input type="checkbox" name="customer_visible" /> {t("Share with the customer (shows in their Files)")}</label>}
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    <div><Button disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? t("Uploading…") : t("Upload")}</Button></div>
  </form>;
}

function LabelChoices() {
  const t = useT();
  return <><option value="">{t("Just an attachment")}</option>{Object.entries(fileLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</>;
}

/** What an attachment of a contract or proposal is, and whether the customer sees it. */
export function RecordFileOptions({ id, file: saved, shareable }: { id: number; file: { id: number; name: string; label: FileLabel | null; customer_visible: boolean }; shareable: boolean }) {
  const t = useT();
  const [message, setMessage] = useState<string>();
  const [busy, start] = useTransition();
  const [file, changed] = useOptimistic(saved, (now, change: { label?: FileLabel | null; customer_visible?: boolean }) => ({ ...now, ...change }));
  const save = (change: { label?: FileLabel | null; customer_visible?: boolean }) => start(async () => { changed(change); setMessage((await changeRecordFile(id, file.id, change)).message); });
  return <span className="file-options">
    <select aria-label={t("What {name} is", { name: file.name })} value={file.label ?? ""} disabled={busy} onChange={(event) => save({ label: (event.target.value || null) as FileLabel | null })}><LabelChoices /></select>
    {shareable && <label className="checkbox-row"><input type="checkbox" checked={file.customer_visible} disabled={busy} onChange={(event) => save({ customer_visible: event.target.checked })} /> {t("Shared")}<span className="visually-hidden"> {file.name}</span></label>}
    {message && <small className="field-error" role="alert">{t(message)}</small>}</span>;
}

export function RecordFileDelete({ type, id, file, name }: { type: RecordFileType; id: number; file: number; name: string }) {
  const t = useT();
  return <DeleteDialog quiet label={t("Remove")} title={t("Remove {name}?", { name })} description={t("The file moves to Trash, where an administrator can restore it. If it was shared, the customer stops seeing it.")}
    action={deleteRecordFile.bind(null, type, id, file)} submitLabel={t("Remove file")} />;
}
