import Link from "next/link";
import { Panel, buttonClass } from "@/components/ui";
import { FileTable } from "@/components/customer-files/file-table";
import { UploadFileForm } from "@/components/customer-files/forms";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { filePage, type CustomerFile, type FilesQuery } from "@/lib/customer-files";
import type { Page } from "@/lib/crm";
import styles from "@/components/customer-files/files.module.css";

export const generateMetadata = translatedTitle("Files");

export default async function PortalFiles({ searchParams }: { searchParams: Promise<FilesQuery> }) {
  await requireUser("customer");
  const t = await getT();
  const query = await searchParams;
  const trash = query.view === "trash";
  const page = filePage(query.page);
  const files = await crmApi<Page<CustomerFile>>(`/files${trash ? "/trash" : ""}?page=${page}`);
  function href(page: number) {
    return `/portal/files?${new URLSearchParams({ ...(trash ? { view: "trash" } : {}), page: String(page) })}`;
  }

  return <>
      <div className="page-heading"><div><h1>{trash ? t("File Trash") : t("Files")}</h1>
        <p>{trash ? t("Restore uploads you removed from your Files page.") : t("Upload your documents and download files shared with your account.")}</p></div>
        <Link href={trash ? "/portal/files" : "/portal/files?view=trash"} className={buttonClass()}>{trash ? t("Back to files") : t("View Trash")}</Link>
      </div>
      <div className={styles.stack}>
        {!trash && <Panel className={styles.block}><h2>{t("Upload a file")}</h2><UploadFileForm /></Panel>}
        <Panel>
          <FileTable rows={files.data} trash={trash} t={t} />
          {files.meta.last_page > 1 && <nav className="table-footer" aria-label={t("File pages")}>
            {page > 1 && <Link href={href(page - 1)}>{t("Previous files")}</Link>}
            {page < files.meta.last_page && <Link href={href(page + 1)}>{t("More files")}</Link>}
          </nav>}
        </Panel>
      </div>
  </>;
}
