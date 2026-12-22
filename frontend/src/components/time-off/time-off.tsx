"use client";
import { useActionState } from "react";
import { Button, Panel } from "@/components/ui";
import { StaffCheckboxes } from "@/components/delivery/forms";
import { cancelTimeOff, decideTimeOff, requestTimeOff, type TimeOffState } from "@/lib/time-off-actions";
import { businessZone } from "@/lib/follow-up";
import { timeOffStatus, type TimeOff } from "@/lib/time-off";
import type { StaffMember } from "@/lib/crm";
import { useT } from "@/components/i18n-provider";
import type { T } from "@/lib/i18n";

const when = new Intl.DateTimeFormat("en-US", { timeZone: businessZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const span = (item: TimeOff, t: T) => t("{date} to {date2}", { date: when.format(new Date(item.starts_at)), date2: when.format(new Date(item.ends_at)) });

function Notice({ state }: { state: TimeOffState }) {
  const t = useT();
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p> : null;
}

export function RequestForm({ types, staff }: { types: Record<string, string>; staff: StaffMember[] }) {
  const t = useT();
  const [state, action, busy] = useActionState(requestTimeOff, {});
  return <Panel><h2>{t("Ask for time off")}</h2>
    <form action={action} className="form-stack" key={state.saved ? "sent" : "draft"}>
      <div className="form-grid">
        <label className="field">{t("Type")}<select name="leave_type" required defaultValue="vacation">
          {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        <label className="field">{t("Short description")}<input name="subject" required maxLength={190} placeholder={t("Family trip")} /></label>
        <label className="field">{t("From (Eastern time)")}<input type="datetime-local" name="starts_at" required /></label>
        <label className="field">{t("Until (Eastern time)")}<input type="datetime-local" name="ends_at" required /></label>
      </div>
      <label className="field">{t("Details (optional)")}<textarea name="reason" rows={3} maxLength={5000} /></label>
      {staff.length > 0 && <details><summary>{t("Let people know (optional)")}</summary>
        <StaffCheckboxes name="recipient_ids" legend={t("Also tell")} options={staff} selected={[]} /></details>}
      <Notice state={state} />
      <div><Button variant="primary" disabled={busy}>{busy ? t("Sending…") : t("Send request")}</Button></div>
    </form>
  </Panel>;
}

function Decision({ item }: { item: TimeOff }) {
  const t = useT();
  const [state, action, busy] = useActionState(decideTimeOff.bind(null, item.id), {});
  return <form action={action} className="form-stack">
    <label className="field">{t("Note to {name} (needed to decline)", { name: item.user.name })}<input name="note" maxLength={2000} /></label>
    <Notice state={state} />
    <div className="form-actions">
      <Button variant="primary" name="action" value="approve" disabled={busy}>{t("Approve")}</Button>
      <Button name="action" value="decline" disabled={busy}>{t("Decline")}</Button>
    </div>
  </form>;
}

function Cancel({ item }: { item: TimeOff }) {
  const t = useT();
  const [state, action, busy] = useActionState(cancelTimeOff.bind(null, item.id), {});
  return <form action={action}><Notice state={state} /><Button disabled={busy}>{busy ? t("Cancelling…") : t("Cancel request")}</Button></form>;
}

export function TimeOffList({ items, types, empty, showPerson }: { items: TimeOff[]; types: Record<string, string>; empty: string; showPerson?: boolean }) {
  const t = useT();
  if (!items.length) return <div className="empty-state"><p>{empty}</p></div>;
  return <ul className="time-off-list">{items.map((item) => <li key={item.id}>
    <div className="time-off-head">
      <strong>{showPerson ? `${item.user.name}: ` : ""}{item.subject}</strong>
      <span className={`pill ${timeOffStatus[item.status].tone}`}>{t(timeOffStatus[item.status].label)}</span>
    </div>
    <p className="muted">{t(types[item.leave_type] ?? item.leave_type)} · {span(item, t)}</p>
    {item.reason && <p className="delivery-text">{item.reason}</p>}
    {item.recipients.length > 0 && <p className="muted">{t("Also told: {recipients}", { recipients: item.recipients.map(({ name }) => name).join(", ") })}</p>}
    {item.reviewer && <p className="muted">{item.status === "approved" ? item.review_note ? t("Approved by {name}: {review_note}", { name: item.reviewer.name, review_note: item.review_note }) : t("Approved by {name}", { name: item.reviewer.name }) : item.review_note ? t("Declined by {name}: {review_note}", { name: item.reviewer.name, review_note: item.review_note }) : t("Declined by {name}", { name: item.reviewer.name })}</p>}
    {item.can_decide && <Decision item={item} />}
    {item.can_cancel && <Cancel item={item} />}
  </li>)}</ul>;
}
