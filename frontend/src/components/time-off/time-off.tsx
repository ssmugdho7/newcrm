"use client";
import { useActionState } from "react";
import { Button, Panel } from "@/components/ui";
import { StaffCheckboxes } from "@/components/delivery/forms";
import { cancelTimeOff, decideTimeOff, requestTimeOff, type TimeOffState } from "@/lib/time-off-actions";
import { businessZone } from "@/lib/follow-up";
import { timeOffStatus, type TimeOff } from "@/lib/time-off";
import type { StaffMember } from "@/lib/crm";

const when = new Intl.DateTimeFormat("en-US", { timeZone: businessZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const span = (item: TimeOff) => `${when.format(new Date(item.starts_at))} to ${when.format(new Date(item.ends_at))}`;

function Notice({ state }: { state: TimeOffState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

export function RequestForm({ types, staff }: { types: Record<string, string>; staff: StaffMember[] }) {
  const [state, action, busy] = useActionState(requestTimeOff, {});
  return <Panel><h2>Ask for time off</h2>
    <form action={action} className="form-stack" key={state.saved ? "sent" : "draft"}>
      <div className="form-grid">
        <label className="field">Type<select name="leave_type" required defaultValue="vacation">
          {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="field">Short description<input name="subject" required maxLength={190} placeholder="Family trip" /></label>
        <label className="field">From (Eastern time)<input type="datetime-local" name="starts_at" required /></label>
        <label className="field">Until (Eastern time)<input type="datetime-local" name="ends_at" required /></label>
      </div>
      <label className="field">Details (optional)<textarea name="reason" rows={3} maxLength={5000} /></label>
      {staff.length > 0 && <details><summary>Let people know (optional)</summary>
        <StaffCheckboxes name="recipient_ids" legend="Also tell" options={staff} selected={[]} /></details>}
      <Notice state={state} />
      <div><Button variant="primary" disabled={busy}>{busy ? "Sending…" : "Send request"}</Button></div>
    </form>
  </Panel>;
}

function Decision({ item }: { item: TimeOff }) {
  const [state, action, busy] = useActionState(decideTimeOff.bind(null, item.id), {});
  return <form action={action} className="form-stack">
    <label className="field">Note to {item.user.name} (needed to decline)<input name="note" maxLength={2000} /></label>
    <Notice state={state} />
    <div className="form-actions">
      <Button variant="primary" name="action" value="approve" disabled={busy}>Approve</Button>
      <Button name="action" value="decline" disabled={busy}>Decline</Button>
    </div>
  </form>;
}

function Cancel({ item }: { item: TimeOff }) {
  const [state, action, busy] = useActionState(cancelTimeOff.bind(null, item.id), {});
  return <form action={action}><Notice state={state} /><Button disabled={busy}>{busy ? "Cancelling…" : "Cancel request"}</Button></form>;
}

export function TimeOffList({ items, types, empty, showPerson }: { items: TimeOff[]; types: Record<string, string>; empty: string; showPerson?: boolean }) {
  if (!items.length) return <div className="empty-state"><p>{empty}</p></div>;
  return <ul className="time-off-list">{items.map((item) => <li key={item.id}>
    <div className="time-off-head">
      <strong>{showPerson ? `${item.user.name}: ` : ""}{item.subject}</strong>
      <span className={`pill ${timeOffStatus[item.status].tone}`}>{timeOffStatus[item.status].label}</span>
    </div>
    <p className="muted">{types[item.leave_type] ?? item.leave_type} · {span(item)}</p>
    {item.reason && <p className="delivery-text">{item.reason}</p>}
    {item.recipients.length > 0 && <p className="muted">Also told: {item.recipients.map(({ name }) => name).join(", ")}</p>}
    {item.reviewer && <p className="muted">{item.status === "approved" ? "Approved" : "Declined"} by {item.reviewer.name}{item.review_note ? `: ${item.review_note}` : ""}</p>}
    {item.can_decide && <Decision item={item} />}
    {item.can_cancel && <Cancel item={item} />}
  </li>)}</ul>;
}
