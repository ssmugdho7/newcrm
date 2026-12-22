import { Download, ExternalLink, FileText } from "lucide-react";
import { DataTable, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import type { CustomerFile } from "@/lib/customer-files";
import { deleteCustomerFile } from "@/lib/customer-file-actions";
import { formatDate } from "@/lib/crm";
import { RestoreFileButton, ShareFileForm } from "./forms";
import styles from "./files.module.css";
import type { T } from "@/lib/i18n";
import { useT } from "#use-t";

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function visibility(file: CustomerFile, t: T) {
  if (file.customer_visible) return t("Shared with account");
  const names = (file.contacts ?? []).filter((contact) => file.shared_with?.includes(contact.id)).map((contact) => contact.name);
  const own = file.customer_upload ? t("Customer upload") : "";
  if (names.length) return [own, t("Shared with {names}", { names: names.join(", ") })].filter(Boolean).join(" · ");
  return own || "Staff only";
}

export function FileTable({ rows, admin = false, trash = false }: { rows: CustomerFile[]; admin?: boolean; trash?: boolean; }) {
  const t = useT();
  if (!rows.length) return <div className="empty-state"><FileText size={23} /><h2>{trash ? t("Trash is empty") : t("No files yet")}</h2></div>;

  return <DataTable label={trash ? t("Trashed files") : t("Customer files")}>
    <thead><tr><th scope="col">{t("File")}</th>{admin && <><th scope="col">{t("Account")}</th><th scope="col">{t("Visibility")}</th></>}
      <th scope="col">{t("Size")}</th><th scope="col">{trash ? t("Deleted") : t("Uploaded")}</th><th scope="col">{t("Actions")}</th>
    </tr></thead>
    <tbody>{rows.map((file) => <tr key={file.id}>
      <th scope="row">{file.name}</th>
      {admin && <><td>{file.account ?? t("Unknown")}</td><td>{t(visibility(file, t))}</td></>}
      <td>{file.link_url ? t("Link") : fileSize(file.size)}</td><td>{formatDate((trash && file.deleted_at) || file.uploaded_at, t.locale)}</td>
      <td>{trash ? <RestoreFileButton id={file.id} name={file.name} /> : <div className={styles.actions}>
        {file.link_url ? <a href={file.link_url} target="_blank" rel="noopener noreferrer" className={buttonClass({ size: "compact" })}><ExternalLink size={15} aria-hidden="true" /> {t("Open link")}</a>
          : <a href={`/file-download/${file.id}`} className={buttonClass({ size: "compact" })}><Download size={15} /> {t("Download")}</a>}
        {admin && <ShareFileForm key={`${file.customer_visible}-${file.shared_with?.join()}`} file={file} />}
        {file.can_delete && <DeleteDialog label={t("Delete")} title={t("Delete {name}?", { name: file.name })}
          description={t("This file will move to Trash and can be restored.")} action={deleteCustomerFile.bind(null, file.id, admin)} quiet />}
      </div>}</td>
    </tr>)}</tbody>
  </DataTable>;
}
