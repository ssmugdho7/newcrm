import { Download, Paperclip } from "lucide-react";
import { RecordFileDelete, RecordFileUpload } from "@/components/record-file-controls";
import { Panel } from "@/components/ui";
import { crmApi } from "@/lib/api";
import type { RecordFileType } from "@/lib/record-file-actions";

export type { RecordFileType };
type RecordFile = { id: number; name: string; size: number; customer_visible: boolean };

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Attachments on a contract, proposal, estimate, invoice or expense: open, and with `editable`, add and remove.
 * `shareable` is false when the record has no customer, such as an overhead expense or a proposal to a lead.
 */
export async function RecordFiles({ type, id, shareable, editable }: { type: RecordFileType; id: number; shareable: boolean; editable: boolean }) {
  const { data } = await crmApi<{ data: RecordFile[] }>(`/records/${type}/${id}/files`);
  return <Panel className="vendor-files no-print">
    <h2><Paperclip size={17} aria-hidden="true" /> {type === "expense" ? "Receipts and files" : "Attachments"}</h2>
    {data.length ? <ul className="vendor-file-list">{data.map((file) => <li key={file.id}>
      <a href={`/record-file/${type}/${id}/${file.id}`} className="vendor-file-name"><Download size={15} aria-hidden="true" />{file.name}</a>
      <small className="muted">{size(file.size)}{file.customer_visible ? " · Shared with the customer" : ""}</small>
      {editable && <RecordFileDelete type={type} id={id} file={file.id} name={file.name} />}
    </li>)}</ul> : <p className="muted">No files yet.</p>}
    {editable && <RecordFileUpload type={type} id={id} shareable={shareable} />}
  </Panel>;
}
