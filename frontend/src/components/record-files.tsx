import { Download, Paperclip } from "lucide-react";
import { Panel } from "@/components/ui";
import { crmApi } from "@/lib/api";

export type RecordFileType = "agreement" | "sales-document" | "expense";
type RecordFile = { id: number; name: string; size: number; customer_visible: boolean };

const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Attachments on a contract, proposal, estimate, invoice or expense. Most came over from the old CRM. Renders nothing when there are none. */
export async function RecordFiles({ type, id }: { type: RecordFileType; id: number }) {
  const { data } = await crmApi<{ data: RecordFile[] }>(`/records/${type}/${id}/files`);
  if (!data.length) return null;
  return <Panel className="vendor-files no-print">
    <h2><Paperclip size={17} aria-hidden="true" /> {type === "expense" ? "Receipts and files" : "Attachments"}</h2>
    <ul className="vendor-file-list">{data.map((file) => <li key={file.id}>
      <a href={`/record-file/${type}/${id}/${file.id}`} className="vendor-file-name"><Download size={15} aria-hidden="true" />{file.name}</a>
      <small className="muted">{size(file.size)}{file.customer_visible ? " · Shared with the customer" : ""}</small>
    </li>)}</ul>
  </Panel>;
}
