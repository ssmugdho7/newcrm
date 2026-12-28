"use client";

import Link from "@/platform/link";
import { useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ListChecks, Repeat } from "lucide-react";
import { RelatedLink } from "./related";
import { TaskBulkDialog, TaskCopyDialog } from "./task-dialogs";
import { TaskPrioritySelect, TaskStatusSelect } from "./task-selects";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { PeopleStack } from "@/components/leads/leads-table";
import { ListTable, type ListColumn } from "@/components/list-table";
import { Menu } from "@/components/menu";
import { Button } from "@/components/ui";
import { formatDate, type StaffMember } from "@/lib/crm";
import type { Task } from "@/lib/delivery";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { formatDay } from "@/lib/sales";
import { deleteTasks } from "@/lib/task-actions";
import { taskParams, taskQuery, type TaskFilters } from "@/lib/task-list";
import { startTimer, stopTimer } from "@/lib/work-actions";

type Props = {
  rows: Task[]; staff: StaffMember[]; meta: ListMeta; per: number; filters: TaskFilters; prefs: ListPrefs; today: string; manage: boolean;
  /** The task this person's timer runs on. */ timer: number | null; search: ReactNode; empty: ReactNode;
};
const base = "/admin/tasks";
const dash = <span className="muted">—</span>;

/** The legacy columns, in the legacy order. */
export function TasksTable({ rows, staff, meta, per, filters, prefs, today, manage, timer, search, empty }: Props) {
  const t = useT();
  const [asking, setAsking] = useState<{ what: "delete" | "change" | "copy"; rows: Task[]; clear?: () => void } | null>(null);
  const [notice, setNotice] = useState<string>();
  const [busy, start] = useTransition();
  const day = (value?: string | null) => value ? <span className="nowrap">{formatDay(value.slice(0, 10), undefined, t.locale)}</span> : dash;
  const late = (task: Task) => task.status !== "completed" && Boolean(task.due_on) && task.due_on!.slice(0, 10) < today;
  const columns: ListColumn<Task>[] = [
    { id: "status", label: t("Status"), sort: "status", cell: (task) => <TaskStatusSelect task={task} /> },
    { id: "starts_on", label: t("Start date"), sort: "starts_on", cell: (task) => day(task.starts_on) },
    { id: "due_on", label: t("Due date"), sort: "due_on", cell: (task) => late(task) ? <span className="late-date">{day(task.due_on)}<span className="pill pill-lost">{t("Late")}</span></span> : day(task.due_on) },
    { id: "assigned", label: t("Assigned to"), cell: (task) => <PeopleStack people={task.assignees} /> },
    { id: "tags", label: t("Tags"), cell: (task) => task.tag_names?.length ? <span className="pill-row">{task.tag_names.map((tag) => <Link key={tag} className="pill" href={`${base}?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</span> : dash },
    { id: "priority", label: t("Priority"), sort: "priority", cell: (task) => <TaskPrioritySelect task={task} /> },
    { id: "checklist", label: t("Checklist"), numeric: true, extra: true, cell: (task) => task.checklist_items_count ? `${task.checklist_done_count} / ${task.checklist_items_count}` : dash },
    { id: "milestone", label: t("Milestone"), extra: true, cell: (task) => task.milestone?.name ?? dash },
    { id: "creator", label: t("Created by"), extra: true, cell: (task) => task.creator?.name ?? dash },
    { id: "completed", label: t("Finished"), extra: true, cell: (task) => task.completed_at ? <span className="nowrap">{formatDate(task.completed_at, t.locale)}</span> : dash },
  ];
  const params = taskParams(filters).toString();
  const clock = (work: () => ReturnType<typeof stopTimer>) => start(async () => { const result = await work(); setNotice(result.saved ? undefined : result.message); });
  return <>
    {notice && <p className="notice error" role="alert">{t(notice)}</p>}
    <ListTable list="task" label={t("Tasks")} base={base} params={params} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (task) => task.id }}
      name={{ label: t("Task"), sort: "name", cell: (task) => { const name = <span className="visually-hidden"> {task.name}</span>; return <>
        <Link href={`${base}/${task.id}`}>{task.name}</Link>{task.repeat_every ? <Repeat size={13} className="repeat-mark" aria-label={t("Repeating")} /> : null}{task.is_public && <> <span className="pill">{t("Public")}</span></>}
        {task.about && <span className="cell-note"><RelatedLink about={task.about} /></span>}
        <span className="row-links no-print">{task.id === timer ? <button type="button" className="danger-text" disabled={busy} onClick={() => clock(stopTimer)}>{t("Stop timer")}{name}</button>
          : task.status !== "completed" && <button type="button" disabled={busy} onClick={() => clock(() => startTimer(task.id, task.project_id))}>{t("Start timer")}{name}</button>}
          {task.can_edit && <Link href={`${base}/${task.id}?edit=1#edit`}>{t("Edit")}{name}</Link>}
          {(manage || task.project_id === null) && <button type="button" onClick={() => setAsking({ what: "copy", rows: [task] })}>{t("Copy")}{name}</button>}
          {task.can_edit && <button type="button" className="danger-text" onClick={() => setAsking({ what: "delete", rows: [task] })}>{t("Delete")}{name}</button>}</span></>; } }}
      rowClass={(task) => task.status === "completed" ? "row-off" : undefined} rowTitle={(task) => task.name}
      bulk={(chosen, clear) => <><Button type="button" size="compact" onClick={() => setAsking({ what: "change", rows: chosen, clear })}><ListChecks size={15} aria-hidden="true" />{t("Change selected")}</Button>
        <Menu label={t("More")} size="compact" align="start"><a className="menu-item" href={`/task-export?${taskQuery(filters, true)}&ids=${chosen.map(({ id }) => id).join(",")}`} download>{t("Export selected (CSV)")}</a>
          <button type="button" className="menu-item danger-text" onClick={() => setAsking({ what: "delete", rows: chosen, clear })}>{t("Delete selected")}</button></Menu></>}
      exportHref={`/task-export?${taskQuery(filters)}`} search={search} empty={empty} />
    {asking?.what === "delete" && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Move “{title}” to Trash?", { title: asking.rows[0].name }) : t("Move the {count} selected to Trash?", { count: asking.rows.length })}
      description={t("The task will disappear from staff and customer views until it is restored.")}
      action={async (state, data) => { const result = await deleteTasks(asking.rows.map(({ id }) => id), state, data); if (result.saved) asking.clear?.(); return result; }} onClose={() => setAsking(null)} />, document.body)}
    {asking?.what === "change" && <TaskBulkDialog ids={asking.rows.map(({ id }) => id)} staff={staff} onSaved={asking.clear} onClose={() => setAsking(null)} />}
    {asking?.what === "copy" && <TaskCopyDialog task={asking.rows[0]} onClose={() => setAsking(null)} />}
  </>;
}
