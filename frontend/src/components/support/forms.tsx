"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui";
import { createTicket, sendTicketReply, updateTicket } from "@/lib/support-actions";
import { ticketStatuses, type Ticket, type TicketActionState } from "@/lib/support";
import type { Area, StaffMember } from "@/lib/crm";
import styles from "./support.module.css";

function Result({ state, saved }: { state: TicketActionState; saved?: string }) {
  if (state.message) return <p className="notice error" role="alert">{state.message}</p>;
  if (state.saved && saved) return <p className="notice success" role="status">{saved}</p>;
  return null;
}

export function NewTicketForm() {
  const [state, action, pending] = useActionState(createTicket, {});
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  return <form action={action} className={styles.fieldForm}>
    <label className="field">Subject<input required name="subject" maxLength={160} value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
    <label className="field">Message<textarea required name="message" rows={7} maxLength={10000} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
    <Result state={state} />
    <div><Button variant="primary" disabled={pending}>{pending ? "Sending…" : "Submit ticket"}</Button></div>
  </form>;
}

export function ReplyForm({ area, id }: { area: Area; id: number }) {
  const [message, setMessage] = useState("");
  const [state, action, pending] = useActionState(async (previous: TicketActionState, data: FormData) => {
    const result = await sendTicketReply(area, id, previous, data);
    if (result.saved) setMessage("");
    return result;
  }, {});
  return <form action={action} className={styles.fieldForm}>
    <label className="field">Reply<textarea name="message" required rows={5} maxLength={10000}
      value={message} onChange={(event) => setMessage(event.target.value)} disabled={pending} /></label>
    <Result state={state} saved="Reply sent." />
    <div><Button variant="primary" disabled={pending}>{pending ? "Sending…" : "Send reply"}</Button></div>
  </form>;
}

export function ManageTicketForm({ ticket, staff }: { ticket: Ticket; staff?: StaffMember[] }) {
  const [state, action, pending] = useActionState(updateTicket.bind(null, ticket.id), {});
  return <form action={action} className={styles.fieldForm}>
    <div className="form-grid">
      <label className="field" htmlFor="ticket-status">Status</label>
      <select id="ticket-status" name="status" defaultValue={ticket.status}>
        {Object.entries(ticketStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      {staff && <>
        <label className="field" htmlFor="ticket-assignee">Assigned to</label>
        <select id="ticket-assignee" name="assigned_to" defaultValue={ticket.assigned_to ?? ""}>
          <option value="">Unassigned</option>
          {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </select>
      </>}
    </div>
    <Result state={state} saved="Ticket updated." />
    <div><Button disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button></div>
  </form>;
}
