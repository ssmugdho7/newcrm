import Link from "next/link";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { projectStatuses, taskStatuses, type DeliveryPage, type Task } from "@/lib/delivery";
import { english, type T } from "@/lib/i18n";
import { formatDay } from "@/lib/sales";

import styles from "./delivery.module.css";

export function DeliveryPanel({ children }: { children: React.ReactNode }) {
  return <Panel className={styles.panel}>{children}</Panel>;
}

export function Status({ value, t = english }: { value: keyof typeof projectStatuses | keyof typeof taskStatuses; t?: T }) {
  const statuses: Record<string, string> = { ...projectStatuses, ...taskStatuses };
  return <span className={`pill pill-${value}`}>{statuses[value] ? t(statuses[value]) : value}</span>;
}

export function TaskTable({ tasks, empty = "No tasks yet." }: { tasks: Task[]; empty?: string }) {
  if (!tasks.length) return <div className="empty-state">{empty}</div>;
  return <DataTable label="Tasks" className="rows-on-phone">
    <thead><tr><th scope="col">Task</th><th scope="col">Project</th><th scope="col">Status</th><th scope="col">Due</th><th scope="col">Assigned staff</th></tr></thead>
    <tbody>{tasks.map((task) => <tr key={task.id}>
      <th scope="row"><Link href={`/admin/tasks/${task.id}`}>{task.name}</Link></th>
      <td data-label="Project">{task.project && task.project_id ? <Link href={`/admin/projects/${task.project_id}`}>{task.project.name}</Link>
        : <span className="muted">No project{task.customer_account ? ` · ${task.customer_account.name}` : task.lead ? ` · Lead: ${task.lead.name}` : ""}</span>}</td>
      <td><Status value={task.status} /></td><td data-label="Due">{task.due_on ? formatDay(task.due_on.slice(0, 10)) : "—"}</td>
      <td data-label="Staff">{task.assignees.map(({ name }) => name).join(", ") || "Unassigned"}</td>
    </tr>)}</tbody>
  </DataTable>;
}

export function DeliveryPagination({ result, href, query = {}, pageField = "page", t = english }: { result: DeliveryPage<unknown>; href: string; query?: Record<string, string>; pageField?: string; t?: T }) {
  if (result.last_page < 2) return null;
  const atPage = (page: number) => `${href}?${new URLSearchParams({ ...query, [pageField]: String(page) })}`;
  return <nav aria-label={t("Pagination")} className="table-footer">
    <span>{t("Page {page} of {pages}", { page: result.current_page, pages: result.last_page })}</span>
    <div className="pager">
      {result.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={atPage(result.current_page - 1)}>{t("Previous")}</Link>}
      {result.current_page < result.last_page && <Link className={buttonClass({ size: "compact" })} href={atPage(result.current_page + 1)}>{t("Next")}</Link>}
    </div>
  </nav>;
}
