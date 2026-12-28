"use client";
import Link from "@/platform/link";
import { useActionState, useState, useTransition, type CSSProperties } from "react";
import { Lock, Pencil, Pin, PinOff, Plus, StickyNote } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { Button, Panel, buttonClass } from "@/components/ui";
import { deleteNote, pinNote, saveNote } from "@/lib/follow-up-actions";
import type { NoteSubject, RecordNote } from "@/lib/follow-up";
import { timeAgo } from "@/lib/work";
import { useT } from "@/components/i18n-provider";

const placeholders: Record<NoteSubject["type"], string> = {
  customer: "Gate code, preferences, what was agreed…",
  project: "Gate code, preferences, what was agreed…",
  agreement: "What was agreed, who to call, what is still open…",
  sales_document: "What was agreed, who to call, what is still open…",
  ticket: "What was agreed, who to call, what is still open…",
  staff: "Reviews, agreements, things to follow up with them…",
};

const empty: Record<NoteSubject["type"], string> = {
  customer: "No notes yet. Notes are for staff; the customer never sees them.",
  project: "No notes yet. Notes are for staff; the customer never sees them.",
  agreement: "No notes yet. Notes are for staff; the customer never sees them.",
  sales_document: "No notes yet. Notes are for staff; the customer never sees them.",
  ticket: "No notes yet. Notes are for staff; the customer never sees them.",
  staff: "No notes yet. Only people who manage the team see notes here; the team member doesn't.",
};

/** Long notes start folded so one page of notes stays readable. */
const longNote = (body: string) => body.length > 500 || body.split("\n").length > 8;

function NoteForm({ subject, note, onClose }: { subject: NoteSubject; note?: RecordNote; onClose: () => void }) {
  const t = useT();
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof saveNote>>, data: FormData) => {
    const result = await saveNote(subject, note?.id ?? null, previous, data);
    if (result.saved) onClose();
    return { ...result, values: { title: String(data.get("title") ?? ""), body: String(data.get("body") ?? ""), private: data.get("private") === "on" } };
  }, {} as Awaited<ReturnType<typeof saveNote>> & { values?: { title: string; body: string; private: boolean } });
  const values = state.values ?? { title: note?.title ?? "", body: note?.body ?? "", private: note?.private ?? false };
  return <form action={action} className="follow-form">
    <label className="field">{t("Title (optional)")}<input name="title" maxLength={191} defaultValue={values.title} /></label>
    <label className="field">{t("Note")}<textarea name="body" rows={5} maxLength={10000} required defaultValue={values.body} placeholder={t(placeholders[subject.type])} /></label>
    <label className="checkbox-row"><input type="checkbox" name="private" defaultChecked={values.private} /> {t("Only I can see this note")}</label>
    {state.message && !state.saved && <p className="field-error" role="alert">{t(state.message)}</p>}
    <div className="form-actions compact"><Button type="button" size="compact" onClick={onClose}>{t("Cancel")}</Button>
      <Button type="submit" variant="primary" size="compact" disabled={pending}>{pending ? t("Saving…") : t("Save note")}</Button></div>
  </form>;
}

function Note({ subject, note, now }: { subject: NoteSubject; note: RecordNote; now: number }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [pinning, start] = useTransition();
  const folds = longNote(note.body);
  if (editing) return <li><NoteForm subject={subject} note={note} onClose={() => setEditing(false)} /></li>;
  return <li data-row="" className={note.pinned ? "note-card colored pinned" : "note-card colored"} style={{ "--note-color": note.color } as CSSProperties}>
    <div className="note-meta"><strong>{note.by ?? t("Former staff")}</strong><time dateTime={note.created_at}>{timeAgo(note.created_at, now, t)}</time>
      {note.edited_at && <span>{t("Edited")}</span>}
      {note.pinned && <span className="pill"><Pin size={12} aria-hidden="true" /> {t("Pinned")}</span>}
      {note.private && <span className="pill"><Lock size={12} aria-hidden="true" /> {t("Only you")}</span>}</div>
    {note.title && <h3>{note.title}</h3>}
    <p className={folds && !open ? "note-body folded" : "note-body"}>{note.body}</p>
    {folds && <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t("Show less") : t("Show all")}</button>}
    <div className="note-actions">
      <Button type="button" variant="ghost" size="compact" disabled={pinning} onClick={() => start(async () => setProblem((await pinNote(subject, note.id, !note.pinned)).message))}>
        {note.pinned ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />} {note.pinned ? t("Unpin") : t("Pin")}</Button>
      {note.can_edit && note.formatted && <Link href={`/admin/notes/${note.id}/edit`} className={buttonClass({ variant: "ghost", size: "compact" })}><Pencil size={14} aria-hidden="true" /> {t("Edit")}</Link>}
      {note.can_edit && !note.formatted && <Button type="button" variant="ghost" size="compact" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" /> {t("Edit")}</Button>}
      {note.can_delete && <DeleteDialog quiet label={t("Delete")} title={t("Move this note to Trash?")} description={t("It disappears from this page. An administrator can restore it.")} action={deleteNote.bind(null, subject, note.id)} />}
    </div>
    {problem && <p className="field-error" role="alert">{t(problem)}</p>}
  </li>;
}

/** Staff notes on a record or a team member. Customers never see them. */
export function NotesPanel({ subject, notes, now }: { subject: NoteSubject; notes: RecordNote[]; now: number }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  return <Panel className="work-panel" aria-labelledby="notes-heading">
    <header className="work-heading"><StickyNote size={17} aria-hidden="true" /><h2 id="notes-heading">{t("Notes")}</h2>
      {notes.length > 0 && <span className="work-count">{notes.length}</span>}
      {!adding && <Button type="button" size="compact" className="heading-action" onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" />{t("Add a note")}</Button>}</header>
    {adding && <NoteForm subject={subject} onClose={() => setAdding(false)} />}
    {notes.length ? <ul className="note-list">{notes.map((note) => <Note key={note.id} subject={subject} note={note} now={now} />)}</ul>
      : !adding && <p className="work-empty">{t(empty[subject.type])}</p>}
  </Panel>;
}
