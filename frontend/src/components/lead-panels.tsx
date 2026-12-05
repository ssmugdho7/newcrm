"use client";
import { useActionState, useState } from "react";
import { NotebookPen, Pencil } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { addLeadNote, updateLeadDetails } from "@/lib/lead-actions";
import type { Lead } from "@/lib/crm";
import type { LeadCatalog, LeadNote } from "@/lib/leads";
import { timeAgo } from "@/lib/work";
import { LeadDetailFields } from "./lead-detail-fields";

/** Edit a lead's contact and legacy detail fields in place. */
export function LeadDetailsPanel({ lead, catalog, editable }: { lead: Lead; catalog: LeadCatalog; editable: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(lead.name);
  const [contact, setContact] = useState({ email: lead.email ?? "", phone: lead.phone ?? "", source: lead.source });
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof updateLeadDetails>>, data: FormData) => {
    const result = await updateLeadDetails(lead.id, previous, data);
    if (result.saved) setOpen(false);
    return result;
  }, {});
  const err = (key: string) => state.fields?.[key]?.[0] && <small className="field-error">{state.fields[key][0]}</small>;
  if (!open) {
    return editable ? <Button type="button" onClick={() => setOpen(true)}><Pencil size={15} aria-hidden="true" />Edit details</Button> : null;
  }
  return <Panel className="work-panel" aria-labelledby="lead-edit-heading">
    <header className="work-heading"><Pencil size={17} aria-hidden="true" /><h2 id="lead-edit-heading">Edit lead details</h2></header>
    <form action={action} className="form-stack">
      <div className="form-grid">
        <label className="field field-wide">Full name<input name="name" required maxLength={255} value={name} onChange={(event) => setName(event.target.value)} />{err("name")}</label>
        <label className="field">Email address<input name="email" type="email" maxLength={254} value={contact.email} onChange={(event) => setContact({ ...contact, email: event.target.value })} />{err("email")}</label>
        <label className="field">Phone number<input name="phone" type="tel" maxLength={50} value={contact.phone} onChange={(event) => setContact({ ...contact, phone: event.target.value })} />{err("phone")}</label>
        <label className="field">Source<select name="source" value={contact.source} onChange={(event) => setContact({ ...contact, source: event.target.value })}>
          {catalog.sources.map((option) => <option key={option.key} value={option.key}>{option.name}</option>)}</select>{err("source")}</label>
      </div>
      <LeadDetailFields lead={lead} errors={state.fields} />
      {state.message && <p className="notice error" role="alert">{state.message}</p>}
      <div className="form-actions"><Button type="button" onClick={() => setOpen(false)}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={pending}>{pending ? "Saving…" : "Save details"}</Button></div>
    </form>
  </Panel>;
}

export function LeadNotesPanel({ leadId, notes, editable, now }: { leadId: number; notes: LeadNote[]; editable: boolean; now: number }) {
  const [body, setBody] = useState("");
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof addLeadNote>>, data: FormData) => {
    const result = await addLeadNote(leadId, previous, data);
    if (result.saved) setBody("");
    return result;
  }, {});
  return <Panel className="work-panel" aria-labelledby="lead-notes-heading">
    <header className="work-heading"><NotebookPen size={17} aria-hidden="true" /><h2 id="lead-notes-heading">Notes</h2>
      {notes.length > 0 && <span className="work-count">{notes.length}</span>}</header>
    {editable && <form action={action} className="form-stack">
      <label className="field">Add a note<textarea name="body" rows={3} maxLength={5000} required value={body} onChange={(event) => setBody(event.target.value)}
        aria-invalid={Boolean(state.fields?.body)} /></label>
      {state.fields?.body && <small className="field-error">{state.fields.body[0]}</small>}
      {state.message && !state.fields && <p className="notice error" role="alert">{state.message}</p>}
      <div className="form-actions"><Button type="submit" size="compact" disabled={pending || !body.trim()}>{pending ? "Saving…" : "Add note"}</Button></div>
    </form>}
    {notes.length ? <ol className="lead-notes">{notes.map((note) => <li key={note.id}>
      <p>{note.body}</p><small>{note.author} · {timeAgo(note.created_at, now)}</small>
    </li>)}</ol> : <p className="muted">No notes yet.</p>}
  </Panel>;
}
