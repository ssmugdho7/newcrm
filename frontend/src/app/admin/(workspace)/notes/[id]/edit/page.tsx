import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ArrowLeft } from "lucide-react";
import { NoteForm } from "@/components/notes/note-form";
import { getT, requireUser, translatedTitle } from "@/lib/api";
import { readNote, readNoteSetup } from "@/lib/notes-server";

export const generateMetadata = translatedTitle("Edit note");

export default async function EditNote({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const viewer = await requireUser("staff");
  const [note, setup] = await Promise.all([readNote((await params).id), readNoteSetup()]);
  if (!note.can_edit) notFound();
  return <><Link href={`/admin/notes/${note.id}`} className="back-link"><ArrowLeft size={16} /> {t("Back to the note")}</Link>
    <div className="page-heading"><div><h1>{t("Edit note")}</h1></div></div>
    <NoteForm note={note} setup={setup} viewerId={viewer.id} /></>;
}
