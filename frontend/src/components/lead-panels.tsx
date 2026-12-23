"use client";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import { History, NotebookPen, Pencil, Users } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { listError, PeoplePicker } from "@/components/people-picker";
import { DeleteDialog } from "@/components/delete-dialog";
import { addLeadActivity, addLeadNote, assignLead, deleteLeadNote, updateLeadDetails, updateLeadNote } from "@/lib/lead-actions";
import { initials, type Lead, type StaffMember } from "@/lib/crm";
import type { LeadCatalog, LeadNote } from "@/lib/leads";
import { dateTime, toLocalInput } from "@/lib/follow-up";
import { timeAgo } from "@/lib/work";
import { LeadDetailFields } from "./lead-detail-fields";
import { useT } from "@/components/i18n-provider";

/** What is known about the lead (the children), and the form that changes it in place. */
export function LeadDetailsPanel({ lead, catalog, editable, start, children }: { lead: Lead; catalog: LeadCatalog; editable: boolean; /** Open the form right away. */ start?: boolean; children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(Boolean(start) && editable);
  const [name, setName] = useState(lead.name);
  const [contact, setContact] = useState({ email: lead.email ?? "", phone: lead.phone ?? "", source: lead.source });
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof updateLeadDetails>>, data: FormData) => {
    const result = await updateLeadDetails(lead.id, previous, data);
    if (result.saved) setOpen(false);
    return result;
  }, {});
  const err = (key: string) => state.fields?.[key]?.[0] && <small className="field-error">{t(state.fields[key][0])}</small>;
  if (!open) {
    return <Panel className="record-facts"><div className="panel-heading"><h2>{t("Lead information")}</h2>
      {editable && <div className="heading-actions no-print"><Button type="button" size="compact" onClick={() => setOpen(true)}><Pencil size={15} aria-hidden="true" />{t("Edit details")}</Button></div>}</div>{children}</Panel>;
  }
  return <Panel className="work-panel" aria-labelledby="lead-edit-heading">
    <header className="work-heading"><Pencil size={17} aria-hidden="true" /><h2 id="lead-edit-heading">{t("Edit lead details")}</h2></header>
    <form action={action} className="form-stack">
      <div className="form-grid">
        <label className="field field-wide">{t("Full name")}<input name="name" required maxLength={255} value={name} onChange={(event) => setName(event.target.value)} />{err("name")}</label>
        <label className="field">{t("Email address")}<input name="email" type="email" maxLength={254} value={contact.email} onChange={(event) => setContact({ ...contact, email: event.target.value })} />{err("email")}</label>
        <label className="field">{t("Phone number")}<input name="phone" type="tel" maxLength={50} value={contact.phone} onChange={(event) => setContact({ ...contact, phone: event.target.value })} />{err("phone")}</label>
        <label className="field">{t("Source")}<select name="source" value={contact.source} onChange={(event) => setContact({ ...contact, source: event.target.value })}>
          {catalog.sources.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}</select>{err("source")}</label>
      </div>
      <LeadDetailFields lead={lead} errors={state.fields} />
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
        <Button type="submit" variant="primary" disabled={pending}>{pending ? t("Saving…") : t("Save details")}</Button></div>
    </form>
  </Panel>;
}

/** Who works on the lead, and the picker that changes it. */
export function LeadAssigneesPanel({ lead, staff, editable }: { lead: Lead; staff: StaffMember[]; editable: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof assignLead>>, data: FormData) => {
    const result = await assignLead(lead.id, previous, data);
    // In a transition, so the list closes together with the new names arriving, not a moment before them.
    if (result.saved) startTransition(() => setOpen(false));
    return result;
  }, {});
  return <Panel className="work-panel" aria-labelledby="lead-assignees-heading">
    <header className="work-heading"><Users size={17} aria-hidden="true" /><h2 id="lead-assignees-heading">{t("Assigned to")}</h2>
      {editable && staff.length > 0 && !open && <Button type="button" size="compact" className="heading-action" onClick={() => setOpen(true)}>{lead.assignees.length ? t("Change") : t("Assign")}</Button>}</header>
    {open ? <form action={action} className="form-stack">
      <PeoplePicker name="assignee_ids" legend={t("Assigned staff")} options={staff} current={lead.assignees} error={listError(state.fields, "assignee_ids")}
        hint={t("Everyone chosen can open and update the lead.")} />
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" size="compact" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
        <Button type="submit" variant="primary" size="compact" disabled={pending}>{pending ? t("Saving…") : t("Save")}</Button></div>
    </form> : lead.assignees.length ? <ul className="people-names">{lead.assignees.map((person) => <li key={person.id}>
      <span className={`avatar tone-${person.id % 5}`} aria-hidden="true">{initials(person.name)}</span>{person.name}</li>)}</ul>
      : <p className="muted">{t("Nobody is assigned yet.")}</p>}
  </Panel>;
}

type Saved = Awaited<ReturnType<typeof addLeadNote>>;

function LeadNoteRow({ leadId, note, editable, now }: { leadId: number; note: LeadNote; editable: boolean; now: number }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState(note.body);
  const [state, action, pending] = useActionState(async (previous: Saved, data: FormData) => {
    const result = await updateLeadNote(leadId, note.id, previous, data);
    if (result.saved) startTransition(() => setOpen(false));
    return result;
  }, {});
  if (open) return <li><form action={action} className="form-stack">
    <label className="field"><span className="visually-hidden">{t("Note")}</span><textarea name="body" rows={3} maxLength={5000} required value={body} onChange={(event) => setBody(event.target.value)} /></label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Button type="button" size="compact" onClick={() => { setBody(note.body); setOpen(false); }}>{t("Cancel")}</Button><Button variant="primary" size="compact" disabled={pending || !body.trim()}>{pending ? t("Saving…") : t("Save")}</Button></div></form></li>;
  return <li>
    {note.contacted_at && <p className="note-contact"><span className="pill pill-won">{t("Contacted {when}", { when: dateTime(note.contacted_at, t.locale) })}</span></p>}
    <p>{note.body}</p><small>{note.author} · {timeAgo(note.created_at, now, t)}</small>
    {editable && note.can_edit && <span className="note-tools no-print"><Button type="button" size="compact" onClick={() => setOpen(true)}>{t("Edit")}<span className="visually-hidden"> {t("note")}</span></Button>
      <DeleteDialog quiet label={t("Delete")} title={t("Delete this note?")} description={t("The note is gone for good.")} action={deleteLeadNote.bind(null, leadId, note.id)} /></span>}
  </li>;
}

/** The legacy notes: what was said, and whether that was a contact with the lead. */
export function LeadNotesPanel({ leadId, notes, editable, now }: { leadId: number; notes: LeadNote[]; editable: boolean; now: number }) {
  const t = useT();
  const [body, setBody] = useState("");
  const [contacted, setContacted] = useState(false);
  const [state, action, pending] = useActionState(async (previous: Saved, data: FormData) => {
    const result = await addLeadNote(leadId, previous, data);
    if (result.saved) { setBody(""); setContacted(false); }
    return result;
  }, {});
  const wrong = state.fields?.body?.[0] ?? state.fields?.contacted_at?.[0];
  return <Panel className="work-panel" aria-labelledby="lead-notes-heading">
    <header className="work-heading"><NotebookPen size={17} aria-hidden="true" /><h2 id="lead-notes-heading">{t("Notes")}</h2>
      {notes.length > 0 && <span className="work-count">{notes.length}</span>}</header>
    {editable && <form action={action} className="form-stack no-print">
      <label className="field">{t("Add a note")}<textarea name="body" rows={3} maxLength={5000} required value={body} onChange={(event) => setBody(event.target.value)}
        aria-invalid={Boolean(state.fields?.body)} /></label>
      <div className="note-contact-row"><label className="checkbox-row"><input type="checkbox" name="contacted" checked={contacted} onChange={(event) => setContacted(event.target.checked)} /> {t("I got in touch with this lead")}</label>
        {contacted && <label className="field">{t("When")}<input type="datetime-local" name="contacted_at" required defaultValue={toLocalInput(new Date(now).toISOString())} /></label>}</div>
      {wrong && <small className="field-error" role="alert">{t(wrong)}</small>}
      {state.message && !state.fields && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="submit" size="compact" variant="primary" disabled={pending || !body.trim()}>{pending ? t("Saving…") : t("Add note")}</Button></div>
    </form>}
    {notes.length ? <ol className="lead-notes">{notes.map((note) => <LeadNoteRow key={`${note.id}${note.body}`} leadId={leadId} note={note} editable={editable} now={now} />)}</ol> : <p className="muted">{t("No notes yet.")}</p>}
  </Panel>;
}

/** A line somebody adds to the history themselves, such as "Drove by the property". */
export function LeadActivityForm({ leadId }: { leadId: number }) {
  const t = useT();
  const [summary, setSummary] = useState("");
  const [state, action, pending] = useActionState(async (previous: Saved, data: FormData) => {
    const result = await addLeadActivity(leadId, previous, data);
    if (result.saved) setSummary("");
    return result;
  }, {});
  return <Panel className="work-panel no-print" aria-labelledby="lead-activity-heading">
    <header className="work-heading"><History size={17} aria-hidden="true" /><h2 id="lead-activity-heading">{t("Add to the history")}</h2></header>
    <form action={action} className="form-stack"><label className="field"><span className="visually-hidden">{t("What happened")}</span><input name="summary" required maxLength={290} value={summary} onChange={(event) => setSummary(event.target.value)} placeholder={t("Drove by the property, left a flyer…")} /></label>
      {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button size="compact" variant="primary" disabled={pending || !summary.trim()}>{pending ? t("Saving…") : t("Add")}</Button></div></form>
  </Panel>;
}
