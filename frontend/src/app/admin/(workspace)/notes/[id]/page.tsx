import Link from "@/platform/link";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { NoteButtons } from "@/components/notes/note-buttons";
import { LabelPill, PriorityPill, Swatch } from "@/components/notes/note-parts";
import { RecordFiles } from "@/components/record-files";
import { Panel } from "@/components/ui";
import { getT, requireUser, translatedTitle } from "@/lib/api";
import { businessZone } from "@/lib/follow-up";
import { readNote } from "@/lib/notes-server";

export const generateMetadata = translatedTitle("Note");
const notices: Record<string, string> = { added: "Note saved.", updated: "Note updated.", no_file: "The note is saved, but a file didn't come through. Add it again below." };

export default async function NotePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const note = await readNote(id);
  const when = new Intl.DateTimeFormat(t.locale === "es" ? "es-US" : "en-US", { timeZone: businessZone, dateStyle: "medium", timeStyle: "short" });
  const facts: [string, ReactNode][] = [
    [t("Source"), <LabelPill key="source" label={note.source} />],
    [t("Related record"), note.related && (note.related.url ? <Link key="related" href={note.related.url}>{note.related.name}</Link> : note.related.name)],
    [t("Note type"), <LabelPill key="type" label={note.type} />], [t("Priority"), <PriorityPill key="priority" value={note.priority} />], [t("Note color"), <Swatch key="color" color={note.color} />],
    [t("Assigned to"), note.assigned_to?.name], [t("Created by"), note.by ?? t("Former staff")], [t("Created"), when.format(new Date(note.created_at))],
    [t("Edited"), note.edited_at && when.format(new Date(note.edited_at))], [t("Who can see it"), note.private ? t("Only its author and the person it is assigned to") : null],
  ];
  return <>
    <Link href="/admin/notes" className="back-link no-print"><ArrowLeft size={16} /> {t("Back to notes")}</Link>
    <div className="page-heading contract-heading"><div><p className="eyebrow">{t("Note")} #{note.id}</p><h1>{note.title}</h1></div><NoteButtons note={note} /></div>
    {saved && notices[saved] && <p className={`notice ${saved === "no_file" ? "error" : "success"} no-print`} role="status">{t(notices[saved])}</p>}
    <div className="note-page">
      <Panel className="note-sheet" style={{ borderTopColor: note.color }}><div className="kb-body note-text" dangerouslySetInnerHTML={{ __html: note.html }} /></Panel>
      <div className="note-side"><Panel className="note-facts"><dl>{facts.filter(([, value]) => value).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></Panel>
        <RecordFiles type="note" id={note.id} shareable={false} editable={note.can_edit} /></div>
    </div>
  </>;
}
