"use client";
import Link from "@/platform/link";
import { useActionState, useOptimistic, useState, useTransition } from "react";
import { BellRing, Plus, Trash2 } from "lucide-react";
import { Button, IconButton, Panel } from "@/components/ui";
import { PeoplePicker } from "@/components/people-picker";
import { addReminder, removeReminder, setReminderDone } from "@/lib/follow-up-actions";
import { dateTime, reminderPresets, subjectLabels, type Ref, type Reminder, type Subject } from "@/lib/follow-up";
import { useT } from "@/components/i18n-provider";

function ReminderRow({ reminder, onToggle, onRemove, showSubject }: { reminder: Reminder; onToggle: () => void; onRemove: () => void; showSubject?: boolean }) {
  const t = useT();
  return <li data-row="" className={reminder.done ? "done" : reminder.due ? "due" : undefined}>
    <input type="checkbox" checked={reminder.done} onChange={onToggle} aria-label={reminder.done ? t("Mark “{note}” not done", { note: reminder.note }) : t("Mark “{note}” done", { note: reminder.note })} />
    <div>
      <p className="reminder-note">{reminder.note}</p>
      <small>
        {reminder.due && <span className="due-tag">{t("Due")}</span>}
        <time dateTime={reminder.remind_at}>{dateTime(reminder.remind_at, t.locale)}</time>
        {!reminder.mine && reminder.for && <> · {t("for {name}", { name: reminder.for.name })}</>}
        {reminder.mine && reminder.set_by && reminder.for && reminder.set_by !== reminder.for.name && <> · {t("from {set_by}", { set_by: reminder.set_by })}</>}
        {showSubject && <> · {t(subjectLabels[reminder.subject.type])} <Link href={reminder.subject.url}>{reminder.subject.name}</Link></>}
      </small>
    </div>
    <IconButton type="button" className="row-action" aria-label={t("Delete reminder “{note}”", { note: reminder.note })} onClick={onRemove}><Trash2 size={14} /></IconButton>
  </li>;
}

export function ReminderList({ reminders, showSubject, empty }: { reminders: Reminder[]; showSubject?: boolean; empty?: string }) {
  const t = useT();
  const [optimistic, change] = useOptimistic(reminders, (current, next: { id: number; done?: boolean; removed?: boolean }) =>
    next.removed ? current.filter((r) => r.id !== next.id) : current.map((r) => r.id === next.id ? { ...r, done: next.done ?? r.done, due: next.done ? false : r.due } : r));
  const [, start] = useTransition();
  const [error, setError] = useState<string>();
  if (!optimistic.length) return empty ? <p className="work-empty">{empty}</p> : null;
  return <>
    <ul className="reminder-list">{optimistic.map((reminder) => <ReminderRow key={reminder.id} reminder={reminder} showSubject={showSubject}
      onToggle={() => start(async () => { change({ id: reminder.id, done: !reminder.done }); const r = await setReminderDone(reminder.subject, reminder.id, !reminder.done); setError(r.message); })}
      onRemove={() => start(async () => { change({ id: reminder.id, removed: true }); const r = await removeReminder(reminder.subject, reminder.id); setError(r.message); })} />)}</ul>
    {error && <p className="field-error" role="alert">{t(error)}</p>}
  </>;
}

export function RemindersPanel({ subject, reminders, staff, viewerId, now }: { subject: Subject; reminders: Reminder[]; staff: Ref[]; viewerId: number; now: number }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [state, action, pending] = useActionState(async (previous: Awaited<ReturnType<typeof addReminder>>, data: FormData) => {
    const result = await addReminder(subject, previous, data);
    if (result.saved) { setOpen(false); setNote(""); setWhen(""); }
    return result;
  }, {});
  const me = staff.find((member) => member.id === viewerId);
  const people = me ? [{ ...me, name: `${me.name} ${t("(you)")}` }, ...staff.filter((member) => member !== me)] : staff;
  return <Panel className="work-panel" aria-labelledby={`reminders-${subject.type}`}>
    <header className="work-heading"><BellRing size={17} aria-hidden="true" /><h2 id={`reminders-${subject.type}`}>{t("Reminders")}</h2>
      {!open && <Button type="button" size="compact" className="heading-action" onClick={() => setOpen(true)}><Plus size={14} aria-hidden="true" />{t("Add")}</Button>}</header>
    <ReminderList reminders={reminders} empty={open ? undefined : t("No open reminders. Add one so this doesn't slip.")} />
    {open && <form action={action} className="follow-form">
      <div className="preset-row" role="group" aria-label={t("Quick times")}>{reminderPresets(now).map((preset) =>
        <button type="button" key={preset.label} className={when === preset.value ? "chip selected" : "chip"} onClick={() => setWhen(preset.value)}>{t(preset.label)}</button>)}</div>
      <div className="form-grid">
        <label className="field">{t("When")}<input type="datetime-local" name="remind_at" required value={when} onChange={(e) => setWhen(e.target.value)} /></label>
      </div>
      <label className="field">{t("What to follow up on")}<input name="note" required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Call back about the vanity options")} /></label>
      {people.length > 1 && <PeoplePicker name="assignee_ids" legend={t("Who to remind")} options={people} selected={me ? [me.id] : []} hint={t("Each person gets a reminder of their own.")} />}
      {state.message && !state.saved && <p className="field-error" role="alert">{t(state.message)}</p>}
      <div className="form-actions compact"><Button type="button" size="compact" onClick={() => setOpen(false)}>{t("Cancel")}</Button>
        <Button type="submit" variant="primary" size="compact" disabled={pending}>{pending ? t("Saving…") : t("Set reminder")}</Button></div>
    </form>}
  </Panel>;
}
