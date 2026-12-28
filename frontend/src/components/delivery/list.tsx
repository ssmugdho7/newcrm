import Link from "@/platform/link";
import { DataTable, Panel, buttonClass } from "@/components/ui";
import { projectStatuses, taskStatuses, type DeliveryPage, type Task } from "@/lib/delivery";

import styles from "./delivery.module.css";
import { useT } from "#use-t";
import { formatDay } from "@/lib/sales";

export function DeliveryPanel({ children }: { children: React.ReactNode }) {
  return <Panel className={styles.panel}>{children}</Panel>;
}

export function Status({ value }: { value: keyof typeof projectStatuses | keyof typeof taskStatuses }) {
  const t = useT();
  const statuses: Record<string, string> = { ...projectStatuses, ...taskStatuses };
  return <span className={`pill pill-${value}`}>{statuses[value] ? t(statuses[value]) : value}</span>;
}

export function TaskTable({ tasks, empty, inProject }: { tasks: Task[]; empty?: string; /** On a project's own page the milestone says more than the project. */ inProject?: boolean }) {
  const t = useT();
  if (!tasks.length) return <div className="empty-state">{empty ?? t("No tasks yet.")}</div>;
  return <DataTable label={t("Tasks")} className="rows-on-phone">
    <thead><tr><th scope="col">{t("Task")}</th><th scope="col">{inProject ? t("Milestone") : t("Project")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Due")}</th><th scope="col">{t("Assigned staff")}</th></tr></thead>
    <tbody>{tasks.map((task) => <tr key={task.id}>
      <th scope="row"><Link href={`/admin/tasks/${task.id}`}>{task.name}</Link></th>
      <td data-label={inProject ? t("Milestone") : t("Project")}>{inProject ? task.milestone?.name ?? "—" : task.project && task.project_id ? <Link href={`/admin/projects/${task.project_id}`}>{task.project.name}</Link>
        : <span className="muted">{task.customer_account ? `${t("No project")} · ${task.customer_account.name}` : task.lead ? `${t("No project")} · ${t("Lead: {name}", { name: task.lead.name })}` : t("No project")}</span>}</td>
      <td><Status value={task.status} /></td><td data-label={t("Due")}>{task.due_on ? formatDay(task.due_on.slice(0, 10), undefined, t.locale) : "—"}</td>
      <td data-label={t("Staff")}>{task.assignees.map(({ name }) => name).join(", ") || t("Unassigned")}</td>
    </tr>)}</tbody>
  </DataTable>;
}

export function DeliveryPagination({ result, href, query = {}, pageField = "page" }: { result: DeliveryPage<unknown>; href: string; query?: Record<string, string>; pageField?: string }) {
  const t = useT();
  if (result.last_page < 2) return null;
  const atPage = (page: number) => `${href}?${new URLSearchParams({ ...query, [pageField]: String(page) })}`;
  return <nav aria-label={t("Pagination")} className="table-footer" data-rows={result.total} data-pages={result.last_page}>
    <span>{t("Page {page} of {pages}", { page: result.current_page, pages: result.last_page })}</span>
    <div className="pager">
      {result.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={atPage(result.current_page - 1)}>{t("Previous")}</Link>}
      {result.current_page < result.last_page && <Link className={buttonClass({ size: "compact" })} href={atPage(result.current_page + 1)}>{t("Next")}</Link>}
    </div>
  </nav>;
}
