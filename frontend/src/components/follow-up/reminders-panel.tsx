"use client";
import Link from "next/link";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { BellRing, Plus, Trash2 } from "lucide-react";
import { Button, IconButton, Panel } from "@/components/ui";
import { addReminder, removeReminder, setReminderDone } from "@/lib/follow-up-actions";
import { dateTime, reminderPresets, subjectLabels, type Ref, type Reminder, type Subject } from "@/lib/follow-up";

function ReminderRow({ reminder, onToggle, onRemove, showSubject }: { reminder: Reminder; onToggle: () => void; onRemove: () => void; showSubject?: boolean }) {
  return <li className={reminder.done ? "done" : reminder.due ? "due" : undefined}>
    <input type="checkbox" checked={reminder.done} onChange={onToggle} aria-label={`Mark “${reminder.note}” ${reminder.done ? "not done" : "done"}`} />
    <div>
      <p className="reminder-note">{reminder.note}</p>
      <small>
        {reminder.due && <span className="due-tag">Due</span>}
        <time dateTime={reminder.remind_at}>{dateTime(reminder.remind_at)}</time>
        {!reminder.mine && reminder.for && <> · for {reminder.for.name}</>}
        {reminder.mine && reminder.set_by && reminder.for && reminder.set_by !== reminder.for.name && <> · from {reminder.set_by}</>}
        {showSubject && <> · {subjectLabels[reminder.subject.type]} <Link href={reminder.subject.url}>{reminder.subject.name}</Link></>}
      </small>
    </div>
    <IconButton type="button" className="row-action" aria-label={`Delete reminder “${reminder.note}”`} onClick={onRemove}><Trash2 size={14} /></IconButton>
  </li>;
}

export function ReminderList({ reminders, showSubject, empty }: { reminders: Reminder[]; showSubject?: boolean; empty?: string }) {
  const [optimistic, change] = useOptimistic(reminders, (current, next: { id: number; done?: boolean; removed?: boolean }) =>
    next.removed ? current.filter((r) => r.id !== next.id) : current.map((r) => r.id === next.id ? { ...r, done: next.done ?? r.done, due: next.done ? false : r.due } : r));
  const [, start] = useTransition();
  const [error, setError] = useState<string>();
  if (!optimistic.length) return empty ? <p className="work-empty">{empty}</p> : null;
  return <>
    <ul className="reminder-list">{optimistic.map((reminder) => <ReminderRow key={reminder.id} reminder={reminder} showSubject={showSubject}
      onToggle={() => start(async () => { change({ id: reminder.id, done: !reminder.done }); const r = await setReminderDone(reminder.subject, reminder.id, !reminder.done); setError(r.message); })}
      onRemove={() => start(async () => { change({ id: reminder.id, removed: true }); const r = await removeReminder(reminder.subject, reminder.id); setError(r.message); })} />)}</ul>
    {error && <p className="field-error" role="alert">{error}</p>}
  </>;
}

export function RemindersPanel({ subject, reminders, staff, viewerId, now }: { subject: Subject; reminders: Reminder[]; staff: Ref[]; viewerId: number; now: number }) {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof addReminder>>, data: FormData) => {
    const result = await addReminder(subject, previous, data);
    if (result.saved) { setOpen(false); setNote(""); setWhen(""); }
    return result;
  }, {});
  const others = staff.filter((member) => member.id !== viewerId);
  return <Panel className="work-panel" aria-labelledby={`reminders-${subject.type}`}>
    <header className="work-heading"><BellRing size={17} aria-hidden="true" /><h2 id={`reminders-${subject.type}`}>Reminders</h2>
      {!open && <Button type="button" size="compact" className="heading-action" onClick={() => setOpen(true)}><Plus size={14} aria-hidden="true" />Add</Button>}</header>
    <ReminderList reminders={reminders} empty={open ? undefined : "No open reminders. Add one so this doesn't slip."} />
    {open && <form action={action} className="follow-form">
      <div className="preset-row" role="group" aria-label="Quick times">{reminderPresets(now).map((preset) =>
        <button type="button" key={preset.label} className={when === preset.value ? "chip selected" : "chip"} onClick={() => setWhen(preset.value)}>{preset.label}</button>)}</div>
      <div className="form-grid">
        <label className="field">When<input type="datetime-local" name="remind_at" required value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        {others.length > 0 && <label className="field">Remind<select name="user_id" defaultValue=""><option value="">Me</option>{others.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
      </div>
      <label className="field">What to follow up on<input name="note" required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Call back about the vanity options" /></label>
      {state.message && !state.saved && <p className="field-error" role="alert">{state.message}</p>}
      <div className="form-actions compact"><Button type="button" size="compact" onClick={() => setOpen(false)}>Cancel</Button>
        <Button type="submit" variant="primary" size="compact" disabled={pending}>{pending ? "Saving…" : "Set reminder"}</Button></div>
    </form>}
  </Panel>;
}
