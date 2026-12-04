import Link from "next/link";
import { LogOut } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button, Panel, buttonClass } from "@/components/ui";
import { FileTable } from "@/components/customer-files/file-table";
import { UploadFileForm } from "@/components/customer-files/forms";
import { crmApi, requireUser } from "@/lib/api";
import { signOut } from "@/lib/actions";
import { filePage, type CustomerFile, type FilesQuery } from "@/lib/customer-files";
import type { Page } from "@/lib/crm";
import styles from "@/components/customer-files/files.module.css";

export const metadata = { title: "Files" };

export default async function PortalFiles({ searchParams }: { searchParams: Promise<FilesQuery> }) {
  await requireUser("customer");
  const query = await searchParams;
  const trash = query.view === "trash";
  const page = filePage(query.page);
  const files = await crmApi<Page<CustomerFile>>(`/files${trash ? "/trash" : ""}?page=${page}`);
  function href(page: number) {
    return `/portal/files?${new URLSearchParams({ ...(trash ? { view: "trash" } : {}), page: String(page) })}`;
  }

  return <div className="portal">
    <header className="portal-header"><Brand /><nav className={styles.filesNav} aria-label="Customer navigation">
      <Link href="/portal" className={buttonClass({ variant: "ghost" })}>Portal home</Link>
      <form action={signOut.bind(null, "customer")}><Button><LogOut size={16} /> Sign out</Button></form>
    </nav></header>
    <main className="portal-main" id="main-content">
      <div className="page-heading"><div><h1>{trash ? "File Trash" : "Files"}</h1>
        <p>{trash ? "Restore uploads you removed from your Files page." : "Upload your documents and download files shared with your account."}</p></div>
        <Link href={trash ? "/portal/files" : "/portal/files?view=trash"} className={buttonClass()}>{trash ? "Back to files" : "View Trash"}</Link>
      </div>
      <div className={styles.stack}>
        {!trash && <Panel className={styles.block}><h2>Upload a file</h2><UploadFileForm /></Panel>}
        <Panel>
          <FileTable rows={files.data} trash={trash} />
          {files.meta.last_page > 1 && <nav className="table-footer" aria-label="File pages">
            {page > 1 && <Link href={href(page - 1)}>Previous files</Link>}
            {page < files.meta.last_page && <Link href={href(page + 1)}>More files</Link>}
          </nav>}
        </Panel>
      </div>
    </main>
  </div>;
}
