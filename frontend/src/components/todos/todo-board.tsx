"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, GripVertical, Pencil } from "lucide-react";
import { Button } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { addTodo, deleteTodo, placeTodos, renameTodo } from "@/lib/todo-actions";
import { todoStatuses, type Todo, type TodoStatus } from "@/lib/todos";

type Labels = Record<TodoStatus, string>;
type Message = { tone: "error" | "status"; text: string } | null;

export function NewTodo() {
  const [state, action, busy] = useActionState(addTodo, {});
  return <form action={action} className="todo-new" key={state.stamp ?? "draft"}>
    <label className="field">What needs doing?<input name="body" required maxLength={1000} placeholder="Order tile for the Lee bathroom" autoComplete="off" /></label>
    <Button variant="primary" disabled={busy}>{busy ? "Adding…" : "Add"}</Button>
    {state.message && <p className={state.saved ? "visually-hidden" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
  </form>;
}

function EditBody({ todo, onDone }: { todo: Todo; onDone: () => void }) {
  const [state, action, busy] = useActionState(async (previous: object, form: FormData) => {
    const result = await renameTodo(todo.id, previous, form);
    if (result.saved) onDone();
    return result;
  }, {} as { message?: string });
  return <form action={action} className="todo-edit">
    <label className="field">Item<input name="body" required maxLength={1000} defaultValue={todo.body} autoFocus autoComplete="off" /></label>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions"><Button disabled={busy}>{busy ? "Saving…" : "Save"}</Button><Button type="button" variant="ghost" onClick={onDone}>Cancel</Button></div>
  </form>;
}

/**
 * The person's own to-do list. The board shows three columns; the list stacks the same three groups.
 * Drag a card onto another card (it goes before it) or onto a column, or use the checkbox, "Move to" and arrows,
 * which work with a keyboard and on phones. Every move is saved through one server action, so the API keeps the rules.
 */
export function TodoBoard({ items: initial, labels, doneTotal, view }: { items: Todo[]; labels: Labels; doneTotal: number; view: "board" | "list" }) {
  const [items, setItems] = useState(initial);
  const [source, setSource] = useState(initial);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<TodoStatus | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [, startTransition] = useTransition();
  if (initial !== source) {
    // Fresh data from the server (after adding, renaming or deleting) replaces the local copy.
    setSource(initial);
    setItems(initial);
  }
  const column = (status: TodoStatus, list = items) => list.filter((item) => item.status === status);

  /** Moves an item into a column, before another item or at the given end, and saves that column's order. */
  function place(id: number, status: TodoStatus, before: number | null | "top") {
    const item = items.find((entry) => entry.id === id);
    if (!item || before === id) return;
    const rest = items.filter((entry) => entry.id !== id);
    const target = column(status, rest);
    const index = before === "top" ? 0 : before === null ? target.length : Math.max(0, target.findIndex((entry) => entry.id === before));
    const moved = { ...item, status, done_at: status === "done" ? item.done_at ?? new Date().toISOString() : null };
    const ordered = [...target.slice(0, index), moved, ...target.slice(index)];
    if (item.status === status && ordered.every((entry, at) => entry.id === column(status)[at]?.id)) return;
    const previous = items;
    setItems([...rest.filter((entry) => entry.status !== status), ...ordered]);
    startTransition(async () => {
      const result = await placeTodos(status, ordered.map((entry) => entry.id));
      if (result.message) {
        setItems(previous);
        setMessage({ tone: "error", text: result.message });
      } else {
        setMessage({ tone: "status", text: item.status === status ? "Order saved." : `Moved to ${labels[status]}.` });
      }
    });
  }

  function nudge(item: Todo, step: -1 | 1) {
    const list = column(item.status);
    const at = list.findIndex((entry) => entry.id === item.id);
    const neighbour = list[at + step];
    if (!neighbour) return;
    place(item.id, item.status, step === -1 ? neighbour.id : list[at + 2]?.id ?? null);
  }

  return <>
    {message && <p className={message.tone === "error" ? "notice error" : "visually-hidden"} role={message.tone === "error" ? "alert" : "status"}>{message.text}</p>}
    <div className={view === "board" ? "lead-board todo-board" : "todo-list"} aria-label="My to-do items">
      {todoStatuses.map((status) => {
        const cards = column(status);
        const hidden = status === "done" ? Math.max(0, doneTotal - cards.length) : 0;
        return <section key={status} className={`board-column todo-column${over === status ? " is-over" : ""}`} aria-label={`${labels[status]}, ${cards.length} items`}
          onDragOver={(event) => { if (dragging !== null) { event.preventDefault(); setOver(status); } }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null); }}
          onDrop={(event) => { event.preventDefault(); setOver(null); if (dragging !== null) place(dragging, status, null); setDragging(null); }}>
          <header className="board-column-head">
            <h2 className={`todo-heading tone-${status}`}>{labels[status]}</h2>
            <span className="board-count">{status === "done" ? doneTotal : cards.length}</span>
          </header>
          <ul className="board-cards">
            {cards.map((item, at) => <li key={item.id} className={`board-card todo-card${dragging === item.id ? " is-dragging" : ""}${item.status === "done" ? " is-done" : ""}`}
              draggable={editing !== item.id}
              onDragStart={(event) => { setDragging(item.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(item.id)); }}
              onDragEnd={() => { setDragging(null); setOver(null); }}
              onDrop={(event) => { event.preventDefault(); event.stopPropagation(); setOver(null); if (dragging !== null) place(dragging, status, item.id); setDragging(null); }}>
              {editing === item.id ? <EditBody todo={item} onDone={() => setEditing(null)} /> : <>
                <div className="todo-row">
                  <input type="checkbox" className="todo-check" checked={item.status === "done"} aria-label={item.status === "done" ? `Mark "${item.body}" as not done` : `Mark "${item.body}" as done`}
                    onChange={(event) => place(item.id, event.target.checked ? "done" : "todo", "top")} />
                  <p className="todo-body">{item.body}</p>
                  <GripVertical size={16} className="board-grip" aria-hidden="true" />
                </div>
                {item.done_at && item.status === "done" && <p className="board-meta">Done {new Date(item.done_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</p>}
                <div className="todo-tools">
                  <label className="board-move"><span>Move to</span>
                    <select value={item.status} onChange={(event) => place(item.id, event.target.value as TodoStatus, "top")} aria-label={`Move "${item.body}" to another column`}>
                      {todoStatuses.map((option) => <option key={option} value={option}>{labels[option]}</option>)}
                    </select>
                  </label>
                  <span className="todo-icons">
                    <button type="button" className="icon-button" onClick={() => nudge(item, -1)} disabled={at === 0} aria-label={`Move "${item.body}" up`}><ArrowUp size={15} aria-hidden="true" /></button>
                    <button type="button" className="icon-button" onClick={() => nudge(item, 1)} disabled={at === cards.length - 1} aria-label={`Move "${item.body}" down`}><ArrowDown size={15} aria-hidden="true" /></button>
                    <button type="button" className="icon-button" onClick={() => setEditing(item.id)} aria-label={`Edit "${item.body}"`}><Pencil size={15} aria-hidden="true" /></button>
                    <DeleteDialog quiet label="Delete item" title="Delete this to-do item?" description="It is removed from your list for good." action={deleteTodo.bind(null, item.id)} />
                  </span>
                </div>
              </>}
            </li>)}
            {cards.length === 0 && <li className="board-empty">{status === "todo" ? "Nothing to do. Add an item above." : "Drop an item here"}</li>}
          </ul>
          {hidden > 0 && <p className="board-meta todo-hidden">Showing the latest {cards.length}. {hidden} older finished {hidden === 1 ? "item stays" : "items stay"} saved.</p>}
        </section>;
      })}
    </div>
  </>;
}
