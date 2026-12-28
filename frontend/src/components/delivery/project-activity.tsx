import Link from "@/platform/link";
import { CheckCircle2, Clock3, Flag, MessageSquare, PencilLine, Plus, Trash2, type LucideIcon } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import { formatMinutes, timeAgo, type Activity, type ProjectTime } from "@/lib/work";
import { useT } from "#use-t";

const icons: Record<string, [LucideIcon, string]> = {
  "task.created": [Plus, "blue"], "task.status": [CheckCircle2, "green"], "task.updated": [PencilLine, "violet"], "task.trashed": [Trash2, "red"],
  "checklist.done": [CheckCircle2, "green"], "comment.added": [MessageSquare, "blue"], "note.added": [MessageSquare, "blue"], "time.logged": [Clock3, "gold"],
  "milestone.created": [Flag, "violet"], "milestone.updated": [Flag, "violet"],
};

export function ActivityTimeline({ items, now, moreHref }: { items: Activity[]; now: number; moreHref?: string }) {
  const t = useT();
  return <Panel className="work-panel" aria-labelledby="activity-heading">
    <header className="work-heading"><h2 id="activity-heading">{t("Activity")}</h2></header>
    {items.length ? <ol className="timeline">{items.map((item) => {
      const [Icon, tone] = icons[item.action] ?? [PencilLine, "blue"];
      return <li key={item.id}>
        <span className={`metric-icon ${tone}`}><Icon size={14} aria-hidden="true" /></span>
        <p><strong>{item.user ?? t("Someone")}</strong> {item.task && item.summary.includes(item.task.name)
          ? <>{item.summary.split(item.task.name)[0]}<Link href={`/admin/tasks/${item.task.id}`}>{item.task.name}</Link>{item.summary.split(item.task.name).slice(1).join(item.task.name)}</>
          : item.summary}</p>
        <time dateTime={item.created_at}>{timeAgo(item.created_at, now, t)}</time>
      </li>;
    })}</ol> : <p className="work-empty">{t("Changes to tasks, comments, time and milestones will show up here.")}</p>}
    {moreHref && <Link className={buttonClass({ size: "compact", className: "timeline-more" })} href={moreHref} scroll={false}>{t("Show older activity")}</Link>}
  </Panel>;
}

export function ProjectTimeSummary({ time }: { time: ProjectTime }) {
  const t = useT();
  const top = Math.max(1, ...time.people.map((person) => person.minutes));
  return <Panel className="work-panel" aria-labelledby="project-time-heading">
    <header className="work-heading"><Clock3 size={17} aria-hidden="true" /><h2 id="project-time-heading">{t("Time logged")}</h2><span className="work-count">{formatMinutes(time.total_minutes)}</span></header>
    {time.people.length ? <>
      <ul className="hbars compact">{time.people.map((person) => <li key={person.name ?? "unknown"}>
        <span className="hbar-label">{person.name ?? t("Former staff")}</span>
        <span className="hbar-track"><span className="hbar-fill" style={{ width: `${person.minutes / top * 100}%` }} /></span>
        <span className="hbar-value">{formatMinutes(person.minutes)}</span></li>)}</ul>
      {time.tasks.length > 0 && <><h3 className="work-subheading">{t("Most time")}</h3><ul className="time-tasks">{time.tasks.slice(0, 5).map((task) => <li key={task.id}>
        <Link href={`/admin/tasks/${task.id}`}>{task.name ?? t("Removed task")}</Link><span>{formatMinutes(task.minutes)}</span></li>)}</ul></>}
    </> : <p className="work-empty">{t("No time logged yet. Start a timer from any task.")}</p>}
  </Panel>;
}
