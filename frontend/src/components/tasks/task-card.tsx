import { CheckSquare, MessageSquare, Paperclip } from "lucide-react";
import { RelatedLink } from "./related";
import type { BoardCard } from "@/components/status-board";
import { taskPriorities, type Task } from "@/lib/delivery";
import type { T } from "@/lib/i18n";
import { formatDay } from "@/lib/sales";

/** One task on the board: what it is about, when it is due, who is on it, and how far its checklist is. */
export function taskCard(task: Task, today: string, t: T): BoardCard {
  const due = task.due_on?.slice(0, 10), late = Boolean(due) && due! < today && task.status !== "completed";
  const marks: [string, typeof CheckSquare, string | number | undefined][] = [
    [t("Checklist"), CheckSquare, task.checklist_items_count ? `${task.checklist_done_count}/${task.checklist_items_count}` : undefined], [t("Comments"), MessageSquare, task.comments_count || undefined], [t("Files"), Paperclip, task.files_count || undefined],
  ];
  return {
    id: task.id, name: task.name, href: `/admin/tasks/${task.id}`, movable: Boolean(task.can_move),
    body: <>
      {task.about && <p className="board-meta"><RelatedLink about={task.about} /></p>}
      <p className="board-meta">{due ? <span className={late ? "ink-late" : undefined}>{t("Due {date}", { date: formatDay(due, undefined, t.locale) })}</span> : t("No due date")} · {task.assignees.map(({ name }) => name).join(", ") || t("Unassigned")}</p>
      {(marks.some(([, , value]) => value) || (task.priority && task.priority !== "medium") || task.tag_names?.length) ? <p className="board-marks">
        {task.priority && task.priority !== "medium" && <span className={`pill priority-${task.priority}`}>{t(taskPriorities[task.priority])}</span>}
        {marks.map(([label, Icon, value]) => value ? <span key={label} title={label}><Icon size={13} aria-hidden="true" />{value}<span className="visually-hidden"> {label}</span></span> : null)}
        {task.tag_names?.slice(0, 4).map((tag) => <span key={tag} className="pill">{tag}</span>)}</p> : null}
    </>,
  };
}
