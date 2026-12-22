import { UploadTypesForm } from "@/components/upload-types-form";
import { getT, requireAdmin, translatedTitle } from "@/lib/api";
import { getUploadTypes } from "@/lib/upload-types-server";

export const generateMetadata = translatedTitle("File uploads");

export default async function UploadTypesPage() {
  const t = await getT();
  await requireAdmin();
  const upload = await getUploadTypes();
  return <>
    <header className="page-heading">
      <div>
        <p className="eyebrow">{t("Administration")}</p>
        <h1>{t("File uploads")}</h1>
        <p>{t("Choose which file types staff and customers can upload to files, projects, contracts, invoices, expenses, tickets and team chat. Files are always downloaded, never opened in the CRM. Web pages, SVG images, scripts and programs are never allowed. Each file can be up to {max_kb} MB.", { max_kb: Math.round(upload.max_kb / 1024) })}</p>
      </div>
    </header>
    <UploadTypesForm upload={upload} />
  </>;
}
