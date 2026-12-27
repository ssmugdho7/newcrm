"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, GripVertical, Pencil } from "lucide-react";
import { Button } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { addTodo, deleteTodo, placeTodos, renameTodo } from "@/lib/todo-actions";
import { todoStatuses, type Todo, type TodoStatus } from "@/lib/todos";
import { useT } from "@/components/i18n-provider";
import { intlLocale } from "@/lib/i18n";

type Labels = Record<TodoStatus, string>;
type Message = { tone: "error" | "status"; text: string } | null;

export function NewTodo() {
  const t = useT();
  const [state, action, busy] = useActionState(addTodo, {});
  return <form action={action} className="todo-new" key={state.stamp ?? "draft"}>
    <label className="field">{t("What needs doing?")}<input name="body" required maxLength={1000} placeholder={t("Order tile for the Lee bathroom")} autoComplete="off" /></label>
    <Button variant="primary" disabled={busy}>{busy ? t("Adding…") : t("Add")}</Button>
    {state.message && <p className={state.saved ? "visually-hidden" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
  </form>;
}

function EditBody({ todo, onDone }: { todo: Todo; onDone: () => void }) {
  const t = useT();
  const [state, action, busy] = useActionState(async (previous: object, form: FormData) => {
    const result = await renameTodo(todo.id, previous, form);
    if (result.saved) onDone();
    return result;
  }, {} as { message?: string });
  return <form action={action} className="todo-edit">
    <label className="field">{t("Item")}<input name="body" required maxLength={1000} defaultValue={todo.body} autoFocus autoComplete="off" /></label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions"><Button disabled={busy}>{busy ? t("Saving…") : t("Save")}</Button><Button type="button" variant="ghost" onClick={onDone}>{t("Cancel")}</Button></div>
  </form>;
}

/**
 * The person's own to-do list. The board shows three columns; the list stacks the same three groups.
 * Drag a card onto another card (it goes before it) or onto a column, or use the checkbox, "Move to" and arrows,
 * which work with a keyboard and on phones. Every move is saved through one server action, so the API keeps the rules.
 */
export function TodoBoard({ items: initial, labels, doneTotal, view }: { items: Todo[]; labels: Labels; doneTotal: number; view: "board" | "list" }) {
  const t = useT();
  const [items, setItems] = useState(initial);
  const [source, setSource] = useState(initial);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<TodoStatus | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [saving, startTransition] = useTransition();
  if (initial !== source && !saving) {
    // Fresh data from the server (after adding, renaming or deleting) replaces the local copy. While a move is still
    // being saved it waits, so the answer to a first move doesn't undo a second one made right after it.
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
        setMessage({ tone: "error", text: t(result.message) });
      } else {
        setMessage({ tone: "status", text: item.status === status ? t("Order saved.") : t("Moved to {labels}.", { labels: labels[status] }) });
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
    <div className={view === "board" ? "lead-board todo-board" : "todo-list"} aria-label={t("My to-do items")}>
      {todoStatuses.map((status) => {
        const cards = column(status);
        const hidden = status === "done" ? Math.max(0, doneTotal - cards.length) : 0;
        return <section key={status} className={`board-column todo-column${over === status ? " is-over" : ""}`} aria-label={t("{labels}, {count} items", { labels: labels[status], count: cards.length })}
          onDragOver={(event) => { if (dragging !== null) { event.preventDefault(); setOver(status); } }}
          onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null); }}
          onDrop={(event) => { event.preventDefault(); setOver(null); if (dragging !== null) place(dragging, status, null); setDragging(null); }}>
          <header className="board-column-head">
            <h2 className={`todo-heading tone-${status}`}>{labels[status]}</h2>
            <span className="board-count">{status === "done" ? doneTotal : cards.length}</span>
          </header>
          <ul className="board-cards">
            {cards.map((item, at) => <li key={item.id} data-row="" className={`board-card todo-card${dragging === item.id ? " is-dragging" : ""}${item.status === "done" ? " is-done" : ""}`}
              draggable={editing !== item.id}
              onDragStart={(event) => { setDragging(item.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(item.id)); }}
              onDragEnd={() => { setDragging(null); setOver(null); }}
              onDrop={(event) => { event.preventDefault(); event.stopPropagation(); setOver(null); if (dragging !== null) place(dragging, status, item.id); setDragging(null); }}>
              {editing === item.id ? <EditBody todo={item} onDone={() => setEditing(null)} /> : <>
                <div className="todo-row">
                  <input type="checkbox" className="todo-check" checked={item.status === "done"} aria-label={item.status === "done" ? t("Mark \"{body}\" as not done", { body: item.body }) : t("Mark \"{body}\" as done", { body: item.body })}
                    onChange={(event) => place(item.id, event.target.checked ? "done" : "todo", "top")} />
                  <p className="todo-body">{item.body}</p>
                  <GripVertical size={16} className="board-grip" aria-hidden="true" />
                </div>
                {item.done_at && item.status === "done" && <p className="board-meta">{t("Done {date}", { date: new Date(item.done_at).toLocaleDateString(intlLocale(t.locale), { month: "short", day: "numeric", year: "numeric" }) })}</p>}
                <div className="todo-tools">
                  <label className="board-move"><span>{t("Move to")}</span>
                    <select value={item.status} onChange={(event) => place(item.id, event.target.value as TodoStatus, "top")} aria-label={t("Move \"{body}\" to another column", { body: item.body })}>
                      {todoStatuses.map((option) => <option key={option} value={option}>{labels[option]}</option>)}
                    </select>
                  </label>
                  <span className="todo-icons">
                    <button type="button" className="icon-button" onClick={() => nudge(item, -1)} disabled={at === 0} aria-label={t("Move \"{body}\" up", { body: item.body })}><ArrowUp size={15} aria-hidden="true" /></button>
                    <button type="button" className="icon-button" onClick={() => nudge(item, 1)} disabled={at === cards.length - 1} aria-label={t("Move \"{body}\" down", { body: item.body })}><ArrowDown size={15} aria-hidden="true" /></button>
                    <button type="button" className="icon-button" onClick={() => setEditing(item.id)} aria-label={t("Edit \"{body}\"", { body: item.body })}><Pencil size={15} aria-hidden="true" /></button>
                    <DeleteDialog quiet label={t("Delete item")} title={t("Delete this to-do item?")} description={t("It is removed from your list for good.")} action={deleteTodo.bind(null, item.id)} />
                  </span>
                </div>
              </>}
            </li>)}
            {cards.length === 0 && <li className="board-empty">{status === "todo" ? t("Nothing to do. Add an item above.") : t("Drop an item here")}</li>}
          </ul>
          {hidden > 0 && <p className="board-meta todo-hidden">{hidden === 1 ? t("Showing the latest {count}. {hidden} older finished item stays saved.", { count: cards.length, hidden }) : t("Showing the latest {count}. {hidden} older finished items stay saved.", { count: cards.length, hidden })}</p>}
        </section>;
      })}
    </div>
  </>;
}
