"use client";

import { useActionState } from "react";
import { Upload } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button } from "@/components/ui";
import { deleteRecordFile, uploadRecordFile, type RecordFileType } from "@/lib/record-file-actions";

const accept = ".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.txt,.csv,.doc,.docx,.xls,.xlsx";

export function RecordFileUpload({ type, id, shareable }: { type: RecordFileType; id: number; shareable: boolean }) {
  const [state, action, pending] = useActionState(uploadRecordFile.bind(null, type, id), {});
  const hint = `record-file-types-${type}-${id}`;
  return <form action={action} className="form-stack" key={state.saved ? state.message : undefined}>
    <label className="field">Add a file<input type="file" name="file" required accept={accept} aria-describedby={hint} /></label>
    <small id={hint} className="field-hint">PDF, photo (including iPhone HEIC), Word, Excel or text file. Up to 10 MB.</small>
    {shareable && <label className="checkbox-row"><input type="checkbox" name="customer_visible" /> Share with the customer (shows in their Files)</label>}
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    <div><Button disabled={pending}><Upload size={16} aria-hidden="true" />{pending ? "Uploading…" : "Upload"}</Button></div>
  </form>;
}

export function RecordFileDelete({ type, id, file, name }: { type: RecordFileType; id: number; file: number; name: string }) {
  return <DeleteDialog quiet label="Remove" title={`Remove ${name}?`} description="The file moves to Trash, where an administrator can restore it. If it was shared, the customer stops seeing it."
    action={deleteRecordFile.bind(null, type, id, file)} submitLabel="Remove file" />;
}
