import { Download, ExternalLink, Paperclip } from "lucide-react";
import { RecordFileDelete, RecordFileOptions, RecordFileUpload } from "@/components/record-file-controls";
import { Panel } from "@/components/ui";
import { fileLabels, type FileLabel } from "@/lib/agreements";
import { crmApi, getT } from "@/lib/api";
import type { RecordFileType } from "@/lib/record-file-actions";

export type { RecordFileType };
type RecordFile = { id: number; name: string; size: number; link_url: string | null; customer_visible: boolean; shared_contacts: number; label: FileLabel | null; locked: boolean; uploaded_by: string | null; can_delete: boolean };

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Attachments on a contract, proposal, estimate, invoice, expense, lead, task or note: open, and with `editable`, add and remove.
 * `shareable` is false when the record has no customer, such as an overhead expense or a proposal to a lead.
 */
export async function RecordFiles({ type, id, shareable, editable }: { type: RecordFileType; id: number; shareable: boolean; editable: boolean }) {
  const t = await getT();
  const { data } = await crmApi<{ data: RecordFile[] }>(`/records/${type}/${id}/files`);
  return <Panel className="vendor-files no-print">
    <h2><Paperclip size={17} aria-hidden="true" /> {type === "expense" ? t("Receipts and files") : type === "lead" || type === "task" || type === "note" ? t("Files") : t("Attachments")}</h2>
    {data.length ? <ul className="vendor-file-list">{data.map((file) => <li key={file.id}>
      {file.label && <span className="pill">{t(fileLabels[file.label])}</span>}
      {file.link_url ? <a href={file.link_url} target="_blank" rel="noopener noreferrer" className="vendor-file-name"><ExternalLink size={15} aria-hidden="true" />{file.name}</a>
        : <a href={`/record-file/${type}/${id}/${file.id}`} className="vendor-file-name"><Download size={15} aria-hidden="true" />{file.name}</a>}
      <small className="muted">{file.link_url ? t("Link") : size(file.size)}{file.customer_visible ? ` · ${t("Shared with the customer")}` : file.shared_contacts ? ` · ${file.shared_contacts === 1 ? t("Shared with {shared_contacts} contact", { shared_contacts: file.shared_contacts }) : t("Shared with {shared_contacts} contacts", { shared_contacts: file.shared_contacts })}` : ""}{file.uploaded_by && (type === "lead" || type === "task") ? ` · ${file.uploaded_by}` : ""}</small>
      {file.locked ? <small className="muted">{t("The customer signed with it, so it stays.")}</small> : editable && <>
        {type === "agreement" && <RecordFileOptions id={id} file={file} shareable={shareable} />}
        {file.can_delete && <RecordFileDelete type={type} id={id} file={file.id} name={file.name} />}</>}
    </li>)}</ul> : <p className="muted">{t("No files yet.")}</p>}
    {editable && <RecordFileUpload type={type} id={id} shareable={shareable} />}
  </Panel>;
}
