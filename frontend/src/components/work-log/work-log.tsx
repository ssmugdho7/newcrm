"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteWorkLog, saveWorkLog, type WorkLogState } from "@/lib/work-log-actions";
import { hours, type WorkLogEntry } from "@/lib/work-log";

function Notice({ state }: { state: WorkLogState }) {
  return state.message ? <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p> : null;
}

function Fields({ entry, categories, today }: { entry?: WorkLogEntry; categories: Record<string, string>; today: string }) {
  return <>
    <div className="form-grid">
      <label className="field">Day<input type="date" name="worked_on" required max={today} defaultValue={entry?.worked_on ?? today} /></label>
      <label className="field">Kind of work<select name="category" defaultValue={entry?.category ?? "project_task"}>
        {Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="field">What you worked on<input name="title" required maxLength={255} defaultValue={entry?.title} placeholder="Kitchen estimate for the Lees" /></label>
      <label className="field">Minutes (optional)<input type="number" name="minutes" min={0} max={1440} inputMode="numeric" defaultValue={entry?.minutes ?? ""} /></label>
    </div>
    <label className="field">Notes (optional)<textarea name="description" rows={2} maxLength={5000} defaultValue={entry?.description ?? ""} /></label>
  </>;
}

export function NewEntry({ categories, today }: { categories: Record<string, string>; today: string }) {
  const [state, action, busy] = useActionState(saveWorkLog.bind(null, null), {});
  return <form action={action} className="form-stack" key={state.stamp ?? "draft"}>
    <Fields categories={categories} today={today} />
    <Notice state={state} />
    <div><Button variant="primary" disabled={busy}>{busy ? "Adding…" : "Add to log"}</Button></div>
  </form>;
}

function Entry({ entry, categories, today, showPerson }: { entry: WorkLogEntry; categories: Record<string, string>; today: string; showPerson: boolean }) {
  const [state, action, busy] = useActionState(saveWorkLog.bind(null, entry.id), {});
  const summary = <>
    <strong>{showPerson ? `${entry.user.name}: ` : ""}{entry.title}</strong>
    <span className="muted">{categories[entry.category] ?? entry.category}{entry.minutes ? ` · ${hours(entry.minutes)}` : ""}</span>
  </>;
  if (!entry.can_change) return <li><div className="work-log-head">{summary}</div>{entry.description && <p className="delivery-text">{entry.description}</p>}</li>;
  return <li><details>
    <summary className="work-log-head">{summary}</summary>
    {entry.description && <p className="delivery-text">{entry.description}</p>}
    <form action={action} className="form-stack" key={`${entry.title}-${entry.minutes}-${entry.worked_on}`}>
      <Fields entry={entry} categories={categories} today={today} />
      <Notice state={state} />
      <div className="form-actions"><Button disabled={busy}>{busy ? "Saving…" : "Save entry"}</Button>
        <DeleteDialog quiet label="Delete entry" title="Delete this log entry?" description="It is removed from the work log for good." action={deleteWorkLog.bind(null, entry.id)} /></div>
    </form>
  </details></li>;
}

export function WorkLogDays({ entries, categories, today, showPerson }: { entries: WorkLogEntry[]; categories: Record<string, string>; today: string; showPerson: boolean }) {
  if (!entries.length) return <div className="empty-state"><p>No entries in these days.</p></div>;
  const days = [...new Set(entries.map((entry) => entry.worked_on))];
  return <div className="work-log-days">{days.map((day) => {
    const items = entries.filter((entry) => entry.worked_on === day);
    const minutes = items.reduce((total, entry) => total + (entry.minutes ?? 0), 0);
    return <section key={day} aria-label={day}>
      <h3>{new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}{minutes ? <span className="muted"> · {hours(minutes)}</span> : null}</h3>
      <ul className="time-off-list">{items.map((entry) => <Entry key={entry.id} entry={entry} categories={categories} today={today} showPerson={showPerson} />)}</ul>
    </section>;
  })}</div>;
}
