"use client";
import { useActionState, useEffect, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "@/platform/link";
import { BookmarkPlus, CheckSquare, Clock3, ListPlus, MessageSquare, Play, Plus, Square, Trash2, X } from "lucide-react";
import { Menu } from "@/components/menu";
import { Button, IconButton, Panel } from "@/components/ui";
import { addChecklistItem, addComment, addSavedItem, assignChecklistItem, forgetChecklistItem, keepChecklistItem, logTime, removeChecklistItem, removeComment, removeTimeEntry, setChecklistItem, startTimer, stopTimer, type WorkState } from "@/lib/work-actions";
import { formatMinutes, timeAgo, type ChecklistItem, type TaskComment, type TimeEntry } from "@/lib/work";
import { initials, type StaffMember } from "@/lib/crm";
import { todayInNewYork } from "@/lib/sales";
import { useT } from "@/components/i18n-provider";

type Ids = { taskId: number; projectId: number | null };

type SavedItem = { id: number; body: string; can_delete: boolean };

export function ChecklistPanel({ taskId, projectId, items, canManage, viewerId, people, saved }: Ids & { items: ChecklistItem[]; canManage: boolean; viewerId: number; /** Who an item can be given to. */ people: StaffMember[]; /** Items kept for every task. */ saved: SavedItem[] }) {
  const t = useT();
  const [optimistic, setOptimistic] = useOptimistic(items, (current, change: { id: number; done?: boolean; removed?: boolean; assigned_to?: StaffMember | null }) =>
    change.removed ? current.filter((item) => item.id !== change.id) : current.map((item) => item.id === change.id ? { ...item, done: change.done ?? item.done, assigned_to: change.assigned_to === undefined ? item.assigned_to : change.assigned_to } : item));
  const [, start] = useTransition();
  const [state, action, pending] = useActionState(addChecklistItem.bind(null, taskId, projectId), {});
  const [error, setError] = useState<string>();
  const [draft, setDraft] = useState("");
  const done = optimistic.filter((item) => item.done).length;
  const percent = optimistic.length ? Math.round(done / optimistic.length * 100) : 0;
  const toggle = (item: ChecklistItem) => start(async () => {
    setOptimistic({ id: item.id, done: !item.done });
    const result = await setChecklistItem(taskId, projectId, item.id, !item.done);
    setError(result.saved ? undefined : result.message);
  });
  const remove = (item: ChecklistItem) => start(async () => {
    setOptimistic({ id: item.id, removed: true });
    const result = await removeChecklistItem(taskId, item.id);
    setError(result.saved ? undefined : result.message);
  });
  const give = (item: ChecklistItem, person: number | null) => start(async () => {
    setOptimistic({ id: item.id, assigned_to: people.find(({ id }) => id === person) ?? null });
    const result = await assignChecklistItem(taskId, projectId, item.id, person);
    setError(result.saved ? undefined : result.message);
  });
  const run = (work: () => Promise<WorkState>) => start(async () => { const result = await work(); setError(result.saved ? undefined : result.message); });
  const kept = new Set(saved.map(({ body }) => body));
  return <Panel className="work-panel" aria-labelledby="checklist-heading">
    <header className="work-heading"><CheckSquare size={17} aria-hidden="true" /><h2 id="checklist-heading">{t("Checklist")}</h2>
      {optimistic.length > 0 && <span className="work-count">{t("{done} of {count}", { done, count: optimistic.length })}</span>}</header>
    {optimistic.length > 0 && <div className="check-progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={t("Checklist progress")}><span style={{ width: `${percent}%` }} /></div>}
    <ul className="checklist">{optimistic.map((item) => <li key={item.id} className={item.done ? "done" : undefined}>
      <label><input type="checkbox" checked={item.done} onChange={() => toggle(item)} /><span>{item.body}</span></label>
      {item.done && item.done_by && <small>{item.done_by}</small>}
      {!item.done && <select className="checklist-person" value={item.assigned_to?.id ?? ""} aria-label={t("Who does “{body}”", { body: item.body })} onChange={(event) => give(item, Number(event.target.value) || null)}><option value="">{t("Anyone")}</option>
        {[...(item.assigned_to && !people.some(({ id }) => id === item.assigned_to!.id) ? [item.assigned_to] : []), ...people].map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>}
      {!kept.has(item.body) && <IconButton type="button" className="row-action" aria-label={t("Keep “{body}” for other tasks", { body: item.body })} title={t("Keep for other tasks")} onClick={() => run(() => keepChecklistItem(taskId, item.body))}><BookmarkPlus size={14} /></IconButton>}
      {(canManage || item.created_by === viewerId) && <IconButton type="button" className="row-action" aria-label={t("Remove “{body}”", { body: item.body })} onClick={() => remove(item)}><Trash2 size={14} /></IconButton>}
    </li>)}</ul>
    <form action={async (data) => { await action(data); setDraft(""); }} className="inline-add">
      <input name="body" maxLength={200} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={optimistic.length ? t("Add another item…") : t("Break this task into steps…")} aria-label={t("New checklist item")} />
      <Button type="submit" size="compact" disabled={pending || !draft.trim()}><Plus size={14} aria-hidden="true" />{t("Add")}</Button>
      {saved.length > 0 && <Menu label={t("Saved items")} icon={<ListPlus size={14} aria-hidden="true" />} size="compact"><ul className="saved-list menu-scroll">{saved.map((item) => <li key={item.id}>
        <button type="button" className="menu-item" onClick={() => run(() => addSavedItem(taskId, projectId, item.body))}>{item.body}</button>
        {item.can_delete && <IconButton type="button" data-stay aria-label={t("Forget “{body}”", { body: item.body })} onClick={() => run(() => forgetChecklistItem(taskId, item.id))}><X size={13} /></IconButton>}</li>)}</ul></Menu>}
    </form>
    {(error || (state.message && !state.saved)) && <p className="field-error" role="alert">{t(error ?? state.message)}</p>}
  </Panel>;
}

export function CommentsPanel({ taskId, projectId, comments, now }: Ids & { comments: TaskComment[]; now: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(addComment.bind(null, taskId, projectId), {});
  const [draft, setDraft] = useState("");
  const [removal, setRemoval] = useState<WorkState>({});
  const [removing, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const end = useRef<HTMLLIElement>(null);
  const count = useRef(comments.length);
  useEffect(() => {
    if (comments.length > count.current) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    count.current = comments.length;
  }, [comments.length]);
  return <Panel className="work-panel" aria-labelledby="comments-heading">
    <header className="work-heading"><MessageSquare size={17} aria-hidden="true" /><h2 id="comments-heading">{t("Discussion")}</h2>{comments.length > 0 && <span className="work-count">{comments.length}</span>}</header>
    {comments.length ? <ol className="comment-thread">{comments.map((comment, index) => <li key={comment.id} ref={index === comments.length - 1 ? end : undefined}>
      <span className={`avatar tone-${(comment.author?.id ?? 0) % 5}`} aria-hidden="true">{initials(comment.author?.name ?? "?")}</span>
      <div><p className="comment-meta"><strong>{comment.author?.name ?? t("Former staff")}</strong><time dateTime={comment.created_at}>{timeAgo(comment.created_at, now, t)}</time>
        {comment.can_delete && <button type="button" className="text-button" disabled={removing} onClick={() => { if (window.confirm(t("Delete this comment?"))) start(async () => setRemoval(await removeComment(taskId, comment.id))); }}>{t("Delete")}</button>}</p>
        <p className="comment-body">{comment.body}</p></div>
    </li>)}</ol> : <p className="work-empty">{t("No comments yet. Ask a question or share an update with the team.")}</p>}
    <form ref={form} action={async (data) => { await action(data); setDraft(""); }} className="comment-form">
      <textarea name="body" rows={2} maxLength={5000} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={t("Write a comment")} placeholder={t("Write a comment…")}
        onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && draft.trim()) { event.preventDefault(); form.current?.requestSubmit(); } }} />
      <div className="comment-actions"><small>{t("Ctrl + Enter to send")} · {t("Only staff see this")}</small><Button type="submit" variant="primary" size="compact" disabled={pending || !draft.trim()}>{pending ? t("Sending…") : t("Comment")}</Button></div>
    </form>
    {((state.message && !state.saved) || removal.message) && <p className="field-error" role="alert">{t(removal.message ?? state.message ?? "")}</p>}
  </Panel>;
}

/** One shared one-second clock for every running-timer display. */
let clockNow = 0;
const clockListeners = new Set<() => void>();
let clockTimer: number | undefined;
function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  queueMicrotask(listener);
  if (clockTimer === undefined) {
    clockNow = Date.now();
    clockTimer = window.setInterval(() => { clockNow = Date.now(); clockListeners.forEach((notify) => notify()); }, 1000);
  }
  return () => {
    clockListeners.delete(listener);
    if (!clockListeners.size) { window.clearInterval(clockTimer); clockTimer = undefined; }
  };
}

function Elapsed({ since }: { since: string }) {
  const t = useT();
  const now = useSyncExternalStore(subscribeClock, () => clockNow, () => 0);
  if (!now) return <span className="elapsed">0:00:00</span>;
  const seconds = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const text = `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return <span className="elapsed" aria-label={t("Running for {time}", { time: formatMinutes(Math.floor(seconds / 60)) })}>{text}</span>;
}

export function TimePanel({ taskId, projectId, entries, total, running, now }: Ids & { entries: TimeEntry[]; total: number; running: TimeEntry | null; now: number }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [message, setMessage] = useState<string>();
  const [state, action, pending] = useActionState(logTime.bind(null, taskId, projectId), {});
  const [manual, setManual] = useState(false);
  const runningHere = running?.task?.id === taskId;
  return <Panel className="work-panel time-panel" aria-labelledby="time-heading">
    <header className="work-heading"><Clock3 size={17} aria-hidden="true" /><h2 id="time-heading">{t("Time")}</h2><span className="work-count">{t("{time} total", { time: formatMinutes(total) })}</span></header>
    <div className={`timer-box${runningHere ? " live" : ""}`}>
      {runningHere && running ? <><span className="live-dot" aria-hidden="true" /><Elapsed since={running.started_at} />
        <Button variant="danger" size="compact" disabled={busy} onClick={() => start(async () => { const r = await stopTimer(); setMessage(r.saved ? undefined : r.message); })}><Square size={13} aria-hidden="true" />{t("Stop")}</Button></>
        : <><div><strong>{t("Track time on this task")}</strong>{running?.task && <small>{t("Stops the timer on {name}", { name: running.task.name })}</small>}</div>
          <Button variant="primary" size="compact" disabled={busy} onClick={() => start(async () => { const r = await startTimer(taskId, projectId); setMessage(r.saved ? undefined : r.message); })}><Play size={13} aria-hidden="true" />{t("Start timer")}</Button></>}
    </div>
    {message && <p className="field-error" role="alert">{t(message)}</p>}
    {manual ? <form action={action} className="form-stack manual-time" key={entries.length}>
      <div className="form-grid">
        <label className="field">{t("Time spent")}<input name="duration" required placeholder="1:30" inputMode="text" autoFocus /></label>
        <label className="field">{t("Date")}<input type="date" name="worked_on" required defaultValue={todayInNewYork()} max={todayInNewYork()} /></label>
      </div>
      <label className="field">{t("Note")}<input name="note" maxLength={300} placeholder={t("What did you work on?")} /></label>
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
      <div className="form-actions"><Button type="button" size="compact" onClick={() => setManual(false)}>{t("Done")}</Button><Button variant="primary" size="compact" disabled={pending}>{pending ? t("Saving…") : t("Log time")}</Button></div>
    </form> : <button type="button" className="text-button" onClick={() => setManual(true)}>{t("+ Log time manually")}</button>}
    {entries.length > 0 && <ul className="time-list">{entries.map((entry) => <li key={entry.id}>
      <div><strong>{entry.running ? t("Running") : formatMinutes(entry.minutes)}</strong><small>{entry.user ?? ""} · {timeAgo(entry.started_at, now, t)}</small>{entry.note && <p>{entry.note}</p>}</div>
      {entry.can_delete && !entry.running && <IconButton type="button" className="row-action" aria-label={t("Delete {time} entry", { time: formatMinutes(entry.minutes) })} onClick={() => { if (window.confirm(t("Delete this time entry?"))) start(async () => { await removeTimeEntry(entry.id, taskId); }); }}><Trash2 size={14} /></IconButton>}
    </li>)}</ul>}
  </Panel>;
}

export function TimerChip({ running }: { running: TimeEntry | null }) {
  const t = useT();
  const [busy, start] = useTransition();
  if (!running) return null;
  return <div className="timer-chip" role="status">
    <span className="live-dot" aria-hidden="true" />
    <Link href={running.task ? `/admin/tasks/${running.task.id}` : "/admin/time"} title={running.task?.name ?? t("Running timer")}><Elapsed since={running.started_at} /><span className="timer-task">{running.task?.name}</span></Link>
    <button type="button" aria-label={t("Stop timer")} disabled={busy} onClick={() => start(async () => { await stopTimer(); })}><Square size={12} /></button>
  </div>;
}

export function DeleteTimeEntryButton({ entryId, label }: { entryId: number; label: string }) {
  const t = useT();
  const [busy, start] = useTransition();
  return <IconButton type="button" className="row-action" aria-label={label} disabled={busy}
    onClick={() => { if (window.confirm(t("Delete this time entry?"))) start(async () => { await removeTimeEntry(entryId); }); }}><Trash2 size={14} /></IconButton>;
}
