import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { NoteImportForm } from "@/components/notes/note-import-form";
import { Panel } from "@/components/ui";
import { getT, requireUser, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Import notes");

export default async function ImportNotes() {
  const t = await getT();
  await requireUser("staff");
  return <><Link className="back-link" href="/admin/notes"><ArrowLeft size={16} /> {t("Back to notes")}</Link>
    <div className="page-heading"><div><h1>{t("Import notes")}</h1><p>{t("Add many notes at once from a spreadsheet. Check the file first: nothing is saved until you press Import notes.")}</p></div></div>
    <Panel className="lead-form"><NoteImportForm /></Panel></>;
}
