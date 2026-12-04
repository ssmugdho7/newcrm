import { Download, FileText } from "lucide-react";
import { DataTable, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import type { CustomerFile } from "@/lib/customer-files";
import { deleteCustomerFile } from "@/lib/customer-file-actions";
import { formatDate } from "@/lib/crm";
import { RestoreFileButton, ShareFileButton } from "./forms";
import styles from "./files.module.css";

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function FileTable({ rows, admin = false, trash = false }: { rows: CustomerFile[]; admin?: boolean; trash?: boolean }) {
  if (!rows.length) return <div className="empty-state"><FileText size={23} /><h2>{trash ? "Trash is empty" : "No files yet"}</h2></div>;

  return <DataTable label={trash ? "Trashed files" : "Customer files"}>
    <thead><tr><th scope="col">File</th>{admin && <><th scope="col">Account</th><th scope="col">Visibility</th></>}
      <th scope="col">Size</th><th scope="col">{trash ? "Deleted" : "Uploaded"}</th><th scope="col">Actions</th>
    </tr></thead>
    <tbody>{rows.map((file) => <tr key={file.id}>
      <th scope="row">{file.name}</th>
      {admin && <><td>{file.account ?? "Unknown"}</td><td>{file.customer_visible ? "Shared with account" : file.customer_upload ? "Customer upload" : "Staff only"}</td></>}
      <td>{fileSize(file.size)}</td><td>{formatDate((trash && file.deleted_at) || file.uploaded_at)}</td>
      <td>{trash ? <RestoreFileButton id={file.id} name={file.name} /> : <div className={styles.actions}>
        <a href={`/file-download/${file.id}`} className={buttonClass({ size: "compact" })}><Download size={15} /> Download</a>
        {admin && <ShareFileButton id={file.id} visible={file.customer_visible === true} />}
        {file.can_delete && <DeleteDialog label="Delete" title={`Delete ${file.name}?`}
          description="This file will move to Trash and can be restored." action={deleteCustomerFile.bind(null, file.id, admin)} quiet />}
      </div>}</td>
    </tr>)}</tbody>
  </DataTable>;
}
