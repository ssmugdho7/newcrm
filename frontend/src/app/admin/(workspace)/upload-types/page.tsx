import { UploadTypesForm } from "@/components/upload-types-form";
import { requireAdmin } from "@/lib/api";
import { getUploadTypes } from "@/lib/upload-types-server";

export const metadata = { title: "File uploads" };

export default async function UploadTypesPage() {
  await requireAdmin();
  const upload = await getUploadTypes();
  return <>
    <header className="page-heading">
      <div>
        <p className="eyebrow">Administration</p>
        <h1>File uploads</h1>
        <p>Choose which file types staff and customers can upload to files, projects, contracts, invoices, expenses, tickets and team chat. Files are always downloaded, never opened in the CRM. Web pages, SVG images, scripts and programs are never allowed. Each file can be up to {Math.round(upload.max_kb / 1024)} MB.</p>
      </div>
    </header>
    <UploadTypesForm upload={upload} />
  </>;
}
