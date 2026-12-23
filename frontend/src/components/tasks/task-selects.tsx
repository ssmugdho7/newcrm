"use client";

import { InstantSelect } from "@/components/instant-select";
import { useT } from "@/components/i18n-provider";
import { taskPriorities, taskStatuses, type Task } from "@/lib/delivery";
import { moveTask, setTaskPriority } from "@/lib/task-actions";

type Props = { task: Pick<Task, "id" | "name" | "status" | "priority" | "can_edit" | "can_move"> };
const choices = (list: Record<string, string>, t: (text: string) => string) => Object.entries(list).map(([value, label]) => ({ value, label: t(label) }));

export function TaskStatusSelect({ task }: Props) {
  const t = useT();
  if (!task.can_move) return <span className={`pill pill-${task.status}`}>{t(taskStatuses[task.status])}</span>;
  return <InstantSelect label={t("Status of {name}", { name: task.name })} value={task.status} options={choices(taskStatuses, t)} pill={(status) => `pill pill-${status}`} save={moveTask.bind(null, task.id)} />;
}

export function TaskPrioritySelect({ task }: Props) {
  const t = useT(), priority = task.priority ?? "medium";
  if (!task.can_edit) return <span className={`pill priority-${priority}`}>{t(taskPriorities[priority])}</span>;
  return <InstantSelect label={t("Priority of {name}", { name: task.name })} value={priority} options={choices(taskPriorities, t)} pill={(value) => `pill priority-${value}`} save={setTaskPriority.bind(null, task.id)} />;
}
