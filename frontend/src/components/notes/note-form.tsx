"use client";

import { useActionState, useCallback, useState } from "react";
import Link from "@/platform/link";
import { PartyPicker } from "@/components/agreements/party-picker";
import { FileField } from "@/components/file-field";
import { useT } from "@/components/i18n-provider";
import { Button, Panel, buttonClass } from "@/components/ui";
import type { Party } from "@/lib/agreement-actions";
import { megabytes } from "@/lib/files";
import { findNoteRecords, saveNotePage } from "@/lib/note-actions";
import { notePriorities, type NoteLabel, type NoteRow, type NoteSetup } from "@/lib/notes";
import { ColorSelect } from "./note-parts";
import { NoteTextEditor } from "./note-text-editor";

/** The choices that are on, with the one the note has already. */
const offered = (list: NoteLabel[], now?: string) => list.filter(({ active, key }) => active || key === now);

/** One form for a new note and an existing one, with the fields of the legacy page in their order. */
export function NoteForm({ note, setup, viewerId, source: startSource, about: startAbout }: { note?: NoteRow; setup: NoteSetup; viewerId: number; /** Where a new note starts from, such as a customer's page. */ source?: string; about?: Party }) {
  const t = useT();
  const [state, action, busy] = useActionState(saveNotePage.bind(null, note?.id ?? null), {});
  const sources = offered(setup.sources, note?.source.key), types = offered(setup.types, note?.type.key);
  const [source, setSource] = useState(note?.source.key ?? startSource ?? "personal_note");
  const [about, setAbout] = useState<Party | null>(note?.record_id ? { type: "customer", id: note.record_id, name: note.related?.name ?? `#${note.record_id}` } : startAbout ?? null);
  const [kind, setKind] = useState(note?.type.key ?? "general");
  const chosen = setup.sources.find(({ key }) => key === source);
  const find = useCallback((query: string) => findNoteRecords(source, query), [source]);
  const person = note ? note.assigned_to?.id : viewerId;
  const staff = note?.assigned_to && !setup.staff.some(({ id }) => id === note.assigned_to!.id) ? [note.assigned_to, ...setup.staff] : setup.staff;
  const wrong = (name: string) => state.fields?.[name] && <small className="field-error">{t(state.fields[name][0])}</small>;
  return <Panel className="lead-form note-form"><form action={action} className="form-stack" onReset={(event) => event.preventDefault()}>
    <div className="form-grid">
      <label className="field">{t("Source")}<select name="source" required value={source} onChange={(event) => { setSource(event.target.value); setAbout(null); }}>{sources.map(({ key, name }) => <option key={key} value={key}>{t(name)}</option>)}</select>
        {source === "personal_note" && <small className="field-hint">{t("Only you and the person it is assigned to see a personal note, administrators included.")}</small>}</label>
      {chosen?.records && <PartyPicker key={source} kind="contract" value={about} onChange={setAbout} find={find} error={state.fields?.record_id?.[0]} words={{ label: t("Related record"), placeholder: t("Search by name or number…"), name: "record_id" }} />}
      <label className="field">{t("Assigned to")}<select name="assigned_to" defaultValue={person ?? ""}><option value="">{t("Nobody")}</option>{staff.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label className="field">{t("Note type")}<select name="type" value={kind} onChange={(event) => setKind(event.target.value)}>{types.map(({ key, name }) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
      <label className="field">{t("Priority")}<select name="priority" defaultValue={note?.priority ?? "medium"}>{Object.entries(notePriorities).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
      <ColorSelect name="color" label={t("Note color")} start={note?.color ?? setup.default_color} own={setup.default_color} />
    </div>
    <label className="field">{t("Title")}<input name="title" required maxLength={191} defaultValue={note?.title ?? ""} aria-invalid={state.fields?.title ? true : undefined} />{wrong("title")}</label>
    <NoteTextEditor name="body" label={t("Note")} defaultValue={note?.html ?? ""} invalid={Boolean(state.fields?.body)} />{wrong("body")}
    {kind === "private" && source !== "personal_note" && <p className="field-hint">{t("Only you and the person it is assigned to see a private note, administrators included.")}</p>}
    {source !== "personal_note" && kind !== "private" && <label className="checkbox-row"><input type="checkbox" name="private" defaultChecked={note?.private ?? false} /> {t("Only I and the person it is assigned to can see this note")}</label>}
    <FileField name="files" label={t("Attachment")} multiple maxFiles={5} maxBytes={megabytes(10)} maxTotalBytes={megabytes(10)} keep={Boolean(state.message)} hint={t("Up to 5 files, together up to 10 MB.")} />
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Link href={note ? `/admin/notes/${note.id}` : "/admin/notes"} className={buttonClass()}>{t("Cancel")}</Link><Button variant="primary" disabled={busy}>{busy ? t("Saving…") : t("Save note")}</Button></div>
  </form></Panel>;
}
