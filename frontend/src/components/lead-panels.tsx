"use client";
import { startTransition, useActionState, useState } from "react";
import { NotebookPen, Pencil, Users } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { listError, PeoplePicker } from "@/components/people-picker";
import { addLeadNote, assignLead, updateLeadDetails } from "@/lib/lead-actions";
import { initials, type Lead, type StaffMember } from "@/lib/crm";
import type { LeadCatalog, LeadNote } from "@/lib/leads";
import { timeAgo } from "@/lib/work";
import { LeadDetailFields } from "./lead-detail-fields";
import { useT } from "@/components/i18n-provider";

/** Edit a lead's contact and legacy detail fields in place. */
export function LeadDetailsPanel({ lead, catalog, editable }: { lead: Lead; catalog: LeadCatalog; editable: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(lead.name);
  const [contact, setContact] = useState({ email: lead.email ?? "", phone: lead.phone ?? "", source: lead.source });
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof updateLeadDetails>>, data: FormData) => {
    const result = await updateLeadDetails(lead.id, previous, data);
    if (result.saved) setOpen(false);
    return result;
  }, {});
  const err = (key: string) => state.fields?.[key]?.[0] && <small className="field-error">{t(state.fields[key][0])}</small>;
  if (!open) {
    return editable ? <Button type="button" onClick={() => setOpen(true)}><Pencil size={15} aria-hidden="true" />{t("Edit details")}</Button> : null;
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

export function LeadNotesPanel({ leadId, notes, editable, now }: { leadId: number; notes: LeadNote[]; editable: boolean; now: number }) {
  const t = useT();
  const [body, setBody] = useState("");
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof addLeadNote>>, data: FormData) => {
    const result = await addLeadNote(leadId, previous, data);
    if (result.saved) setBody("");
    return result;
  }, {});
  return <Panel className="work-panel" aria-labelledby="lead-notes-heading">
    <header className="work-heading"><NotebookPen size={17} aria-hidden="true" /><h2 id="lead-notes-heading">{t("Notes")}</h2>
      {notes.length > 0 && <span className="work-count">{notes.length}</span>}</header>
    {editable && <form action={action} className="form-stack">
      <label className="field">{t("Add a note")}<textarea name="body" rows={3} maxLength={5000} required value={body} onChange={(event) => setBody(event.target.value)}
        aria-invalid={Boolean(state.fields?.body)} /></label>
      {state.fields?.body && <small className="field-error">{t(state.fields.body[0])}</small>}
      {state.message && !state.fields && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions"><Button type="submit" size="compact" disabled={pending || !body.trim()}>{pending ? t("Saving…") : t("Add note")}</Button></div>
    </form>}
    {notes.length ? <ol className="lead-notes">{notes.map((note) => <li key={note.id}>
      <p>{note.body}</p><small>{note.author} · {timeAgo(note.created_at, now, t)}</small>
    </li>)}</ol> : <p className="muted">{t("No notes yet.")}</p>}
  </Panel>;
}
