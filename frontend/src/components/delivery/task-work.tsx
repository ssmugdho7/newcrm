"use client";
import { useActionState, useEffect, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { CheckSquare, Clock3, MessageSquare, Play, Plus, Square, Trash2 } from "lucide-react";
import { Button, IconButton, Panel } from "@/components/ui";
import { addChecklistItem, addComment, logTime, removeChecklistItem, removeComment, removeTimeEntry, setChecklistItem, startTimer, stopTimer, type WorkState } from "@/lib/work-actions";
import { formatMinutes, timeAgo, type ChecklistItem, type TaskComment, type TimeEntry } from "@/lib/work";
import { initials } from "@/lib/crm";
import { todayInNewYork } from "@/lib/sales";

type Ids = { taskId: number; projectId: number | null };

export function ChecklistPanel({ taskId, projectId, items, canManage, viewerId }: Ids & { items: ChecklistItem[]; canManage: boolean; viewerId: number }) {
  const [optimistic, setOptimistic] = useOptimistic(items, (current, change: { id: number; done?: boolean; removed?: boolean }) =>
    change.removed ? current.filter((item) => item.id !== change.id) : current.map((item) => item.id === change.id ? { ...item, done: change.done ?? item.done } : item));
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
  return <Panel className="work-panel" aria-labelledby="checklist-heading">
    <header className="work-heading"><CheckSquare size={17} aria-hidden="true" /><h2 id="checklist-heading">Checklist</h2>
      {optimistic.length > 0 && <span className="work-count">{done} of {optimistic.length}</span>}</header>
    {optimistic.length > 0 && <div className="check-progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist progress"><span style={{ width: `${percent}%` }} /></div>}
    <ul className="checklist">{optimistic.map((item) => <li key={item.id} className={item.done ? "done" : undefined}>
      <label><input type="checkbox" checked={item.done} onChange={() => toggle(item)} /><span>{item.body}</span></label>
      {item.done && item.done_by && <small>{item.done_by}</small>}
      {(canManage || item.created_by === viewerId) && <IconButton type="button" className="row-action" aria-label={`Remove “${item.body}”`} onClick={() => remove(item)}><Trash2 size={14} /></IconButton>}
    </li>)}</ul>
    <form action={async (data) => { await action(data); setDraft(""); }} className="inline-add">
      <input name="body" maxLength={200} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={optimistic.length ? "Add another item…" : "Break this task into steps…"} aria-label="New checklist item" />
      <Button type="submit" size="compact" disabled={pending || !draft.trim()}><Plus size={14} aria-hidden="true" />Add</Button>
    </form>
    {(error || (state.message && !state.saved)) && <p className="field-error" role="alert">{error ?? state.message}</p>}
  </Panel>;
}

export function CommentsPanel({ taskId, projectId, comments, now }: Ids & { comments: TaskComment[]; now: number }) {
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
    <header className="work-heading"><MessageSquare size={17} aria-hidden="true" /><h2 id="comments-heading">Discussion</h2>{comments.length > 0 && <span className="work-count">{comments.length}</span>}</header>
    {comments.length ? <ol className="comment-thread">{comments.map((comment, index) => <li key={comment.id} ref={index === comments.length - 1 ? end : undefined}>
      <span className={`avatar tone-${(comment.author?.id ?? 0) % 5}`} aria-hidden="true">{initials(comment.author?.name ?? "?")}</span>
      <div><p className="comment-meta"><strong>{comment.author?.name ?? "Former staff"}</strong><time dateTime={comment.created_at}>{timeAgo(comment.created_at, now)}</time>
        {comment.can_delete && <button type="button" className="text-button" disabled={removing} onClick={() => { if (window.confirm("Delete this comment?")) start(async () => setRemoval(await removeComment(taskId, comment.id))); }}>Delete</button>}</p>
        <p className="comment-body">{comment.body}</p></div>
    </li>)}</ol> : <p className="work-empty">No comments yet. Ask a question or share an update with the team.</p>}
    <form ref={form} action={async (data) => { await action(data); setDraft(""); }} className="comment-form">
      <textarea name="body" rows={2} maxLength={5000} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label="Write a comment" placeholder="Write a comment…"
        onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && draft.trim()) { event.preventDefault(); form.current?.requestSubmit(); } }} />
      <div className="comment-actions"><small>Ctrl + Enter to send · Only staff see this</small><Button type="submit" variant="primary" size="compact" disabled={pending || !draft.trim()}>{pending ? "Sending…" : "Comment"}</Button></div>
    </form>
    {((state.message && !state.saved) || removal.message) && <p className="field-error" role="alert">{removal.message ?? state.message}</p>}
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
  const now = useSyncExternalStore(subscribeClock, () => clockNow, () => 0);
  if (!now) return <span className="elapsed">0:00:00</span>;
  const seconds = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const text = `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  return <span className="elapsed" aria-label={`Running for ${formatMinutes(Math.floor(seconds / 60))}`}>{text}</span>;
}

export function TimePanel({ taskId, projectId, entries, total, running, now }: Ids & { entries: TimeEntry[]; total: number; running: TimeEntry | null; now: number }) {
  const [busy, start] = useTransition();
  const [message, setMessage] = useState<string>();
  const [state, action, pending] = useActionState(logTime.bind(null, taskId, projectId), {});
  const [manual, setManual] = useState(false);
  const runningHere = running?.task?.id === taskId;
  return <Panel className="work-panel time-panel" aria-labelledby="time-heading">
    <header className="work-heading"><Clock3 size={17} aria-hidden="true" /><h2 id="time-heading">Time</h2><span className="work-count">{formatMinutes(total)} total</span></header>
    <div className={`timer-box${runningHere ? " live" : ""}`}>
      {runningHere && running ? <><span className="live-dot" aria-hidden="true" /><Elapsed since={running.started_at} />
        <Button variant="danger" size="compact" disabled={busy} onClick={() => start(async () => { const r = await stopTimer(); setMessage(r.saved ? undefined : r.message); })}><Square size={13} aria-hidden="true" />Stop</Button></>
        : <><div><strong>Track time on this task</strong>{running?.task && <small>Stops the timer on {running.task.name}</small>}</div>
          <Button variant="primary" size="compact" disabled={busy} onClick={() => start(async () => { const r = await startTimer(taskId, projectId); setMessage(r.saved ? undefined : r.message); })}><Play size={13} aria-hidden="true" />Start timer</Button></>}
    </div>
    {message && <p className="field-error" role="alert">{message}</p>}
    {manual ? <form action={action} className="form-stack manual-time" key={entries.length}>
      <div className="form-grid">
        <label className="field">Time spent<input name="duration" required placeholder="1:30" inputMode="text" autoFocus /></label>
        <label className="field">Date<input type="date" name="worked_on" required defaultValue={todayInNewYork()} max={todayInNewYork()} /></label>
      </div>
      <label className="field">Note<input name="note" maxLength={300} placeholder="What did you work on?" /></label>
      {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
      <div className="form-actions"><Button type="button" size="compact" onClick={() => setManual(false)}>Done</Button><Button variant="primary" size="compact" disabled={pending}>{pending ? "Saving…" : "Log time"}</Button></div>
    </form> : <button type="button" className="text-button" onClick={() => setManual(true)}>+ Log time manually</button>}
    {entries.length > 0 && <ul className="time-list">{entries.map((entry) => <li key={entry.id}>
      <div><strong>{entry.running ? "Running" : formatMinutes(entry.minutes)}</strong><small>{entry.user ?? ""} · {timeAgo(entry.started_at, now)}</small>{entry.note && <p>{entry.note}</p>}</div>
      {entry.can_delete && !entry.running && <IconButton type="button" className="row-action" aria-label={`Delete ${formatMinutes(entry.minutes)} entry`} onClick={() => { if (window.confirm("Delete this time entry?")) start(async () => { await removeTimeEntry(entry.id, taskId); }); }}><Trash2 size={14} /></IconButton>}
    </li>)}</ul>}
  </Panel>;
}

export function TimerChip({ running }: { running: TimeEntry | null }) {
  const [busy, start] = useTransition();
  if (!running) return null;
  return <div className="timer-chip" role="status">
    <span className="live-dot" aria-hidden="true" />
    <Link href={running.task ? `/admin/tasks/${running.task.id}` : "/admin/time"} title={running.task?.name ?? "Running timer"}><Elapsed since={running.started_at} /><span className="timer-task">{running.task?.name}</span></Link>
    <button type="button" aria-label="Stop timer" disabled={busy} onClick={() => start(async () => { await stopTimer(); })}><Square size={12} /></button>
  </div>;
}

export function DeleteTimeEntryButton({ entryId, label }: { entryId: number; label: string }) {
  const [busy, start] = useTransition();
  return <IconButton type="button" className="row-action" aria-label={label} disabled={busy}
    onClick={() => { if (window.confirm("Delete this time entry?")) start(async () => { await removeTimeEntry(entryId); }); }}><Trash2 size={14} /></IconButton>;
}
