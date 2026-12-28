import Link from "@/platform/link";
import { CheckSquare, Plus } from "lucide-react";
import { buttonClass, Panel } from "@/components/ui";
import { taskStatuses, type TaskStatus } from "@/lib/delivery";
import { formatDay } from "@/lib/sales";
import { useT } from "#use-t";

export type RecordTask = { id: number; name: string; status: TaskStatus; due_on: string | null; assignees: { id: number; name: string }[] };
export const openTasks = (tasks: RecordTask[]) => tasks.filter(({ status }) => status !== "completed").length;

/** The tasks about one contract, estimate or invoice, with a button for the next one. */
export function RecordTasks({ tasks, newHref }: { tasks: RecordTask[]; newHref: string }) {
  const t = useT();
  return <Panel className="work-panel">
    <header className="work-heading"><CheckSquare size={17} aria-hidden="true" /><h2>{t("Tasks")}</h2><Link href={newHref} className={buttonClass({ variant: "primary", size: "compact", className: "heading-action" })}><Plus size={15} aria-hidden="true" />{t("New task")}</Link></header>
    {tasks.length ? <ul className="contract-tasks">{tasks.map((task) => <li key={task.id}><Link href={`/admin/tasks/${task.id}`}>{task.name}</Link><span className={task.status === "completed" ? "pill pill-won" : "pill"}>{t(taskStatuses[task.status])}</span>
      <small className="muted">{[task.due_on && t("Due {date}", { date: formatDay(task.due_on, undefined, t.locale) }), task.assignees.map(({ name }) => name).join(", ")].filter(Boolean).join(" · ")}</small></li>)}</ul> : <p className="work-empty">{t("No tasks yet.")}</p>}
  </Panel>;
}
