"use client";

import { useState } from "react";
import { Gantt, type GanttGroup } from "./gantt";
import { useT } from "@/components/i18n-provider";
import { taskStatuses } from "@/lib/delivery";
import type { GanttTask, ProjectGantt as Data } from "@/lib/project-list";

const ways = { milestones: "Milestones", members: "Members", status: "Status" } as const;

/** One project's tasks on a calendar, by milestone, by person or by status. */
export function ProjectGantt({ data, today }: { data: Data; today: string }) {
  const t = useT();
  const [way, setWay] = useState<keyof typeof ways>("milestones");
  const bar = (task: GanttTask, group: string) => ({ id: `${group}-${task.id}`, name: task.name, href: `/admin/tasks/${task.id}`, from: task.starts_on, to: task.due_on, tone: task.status !== "completed" && task.due_on && task.due_on < today ? "late" : task.status, note: task.assignees.map(({ name }) => name).join(", ") || undefined });
  const dated = data.tasks.filter(({ starts_on, due_on }) => starts_on || due_on);
  const people = [...new Map(dated.flatMap(({ assignees }) => assignees).map((person) => [person.id, person])).values()].sort((a, b) => a.name.localeCompare(b.name));
  const groups: GanttGroup[] = way === "milestones" ? [
    ...data.milestones.map((step) => ({ id: `m${step.id}`, name: step.name, bars: [
      ...(step.starts_on || step.due_on ? [{ id: `step-${step.id}`, name: t("The milestone itself"), from: step.starts_on, to: step.due_on, tone: "milestone" }] : []), ...dated.filter(({ milestone_id }) => milestone_id === step.id).map((task) => bar(task, "m"))] })),
    { id: "none", name: data.milestones.length ? t("Without a milestone") : "", bars: dated.filter(({ milestone_id }) => milestone_id === null).map((task) => bar(task, "n")) },
  ] : way === "members" ? [
    ...people.map((person) => ({ id: `p${person.id}`, name: person.name, bars: dated.filter(({ assignees }) => assignees.some(({ id }) => id === person.id)).map((task) => bar(task, `p${person.id}`)) })),
    { id: "nobody", name: t("Unassigned"), bars: dated.filter(({ assignees }) => !assignees.length).map((task) => bar(task, "u")) },
  ] : (Object.keys(taskStatuses) as (keyof typeof taskStatuses)[]).map((status) => ({ id: status, name: t(taskStatuses[status]), bars: dated.filter((task) => task.status === status).map((task) => bar(task, status)) }));
  return <>
    <label className="field gantt-way no-print"><span>{t("Group by")}</span><select value={way} onChange={(event) => setWay(event.target.value as keyof typeof ways)}>{Object.entries(ways).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
    <Gantt label={t("Timeline of the project")} groups={groups} today={today} deadline={data.deadline_on} start="week" legend={[...(Object.keys(taskStatuses) as (keyof typeof taskStatuses)[]).map((tone) => ({ tone, label: t(taskStatuses[tone]) })), { tone: "late", label: t("Late") }]} empty={t("Give tasks or milestones a start or due date to see them here.")} />
  </>;
}
