import Link from "@/platform/link";
import { Columns3, List } from "lucide-react";
import { Panel } from "@/components/ui";
import { NewTodo, TodoBoard } from "@/components/todos/todo-board";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { TodoList } from "@/lib/todos";

export const generateMetadata = translatedTitle("My to-do list");

export default async function TodosPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const view = (await searchParams).view === "list" ? "list" : "board";
  const list = await crmApi<TodoList>("/todos");
  const open = list.data.filter((item) => item.status !== "done").length;
  return <div className="delivery-stack">
    <div className="page-heading">
      <div><p className="eyebrow">{t("Just for you")}</p><h1>{t("My to-do list")}</h1>
        <p>{open === 0 ? t("Jot down what you need to do and move it along as you go. You're all caught up. Nobody else sees this list.") : open === 1 ? t("Jot down what you need to do and move it along as you go. {open} open item. Nobody else sees this list.", { open }) : t("Jot down what you need to do and move it along as you go. {open} open items. Nobody else sees this list.", { open })}</p></div>
      <div className="page-actions">
        <nav className="segmented" aria-label={t("To-do view")}>
          <Link href="/admin/todos" aria-current={view === "board" ? "page" : undefined}><Columns3 size={16} aria-hidden="true" /> {t("Board")}</Link>
          <Link href="/admin/todos?view=list" aria-current={view === "list" ? "page" : undefined}><List size={16} aria-hidden="true" /> {t("List")}</Link>
        </nav>
      </div>
    </div>
    <Panel><NewTodo /></Panel>
    <TodoBoard items={list.data} labels={list.meta.statuses} doneTotal={list.meta.done_total} view={view} />
  </div>;
}
