import Link from "next/link";
import { Columns3, List } from "lucide-react";
import { Panel } from "@/components/ui";
import { NewTodo, TodoBoard } from "@/components/todos/todo-board";
import { crmApi, requireUser } from "@/lib/api";
import type { TodoList } from "@/lib/todos";

export const metadata = { title: "My to-do list" };

export default async function TodosPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  await requireUser("staff");
  const view = (await searchParams).view === "list" ? "list" : "board";
  const list = await crmApi<TodoList>("/todos");
  const open = list.data.filter((item) => item.status !== "done").length;
  return <div className="delivery-stack">
    <div className="page-heading">
      <div><p className="eyebrow">Just for you</p><h1>My to-do list</h1>
        <p>Jot down what you need to do and move it along as you go. {open === 0 ? "You're all caught up." : `${open} open ${open === 1 ? "item" : "items"}.`} Nobody else sees this list.</p></div>
      <div className="page-actions">
        <nav className="segmented" aria-label="To-do view">
          <Link href="/admin/todos" aria-current={view === "board" ? "page" : undefined}><Columns3 size={16} aria-hidden="true" /> Board</Link>
          <Link href="/admin/todos?view=list" aria-current={view === "list" ? "page" : undefined}><List size={16} aria-hidden="true" /> List</Link>
        </nav>
      </div>
    </div>
    <Panel><NewTodo /></Panel>
    <TodoBoard items={list.data} labels={list.meta.statuses} doneTotal={list.meta.done_total} view={view} />
  </div>;
}
