"use client";
import { useActionState } from "react";
import Link from "@/platform/link";
import { ListChecks } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { Status } from "@/components/delivery/list";
import { convertScope, type DeliveryState } from "@/lib/delivery-actions";
import type { ProjectSchedule } from "@/lib/delivery";
import { useT } from "@/components/i18n-provider";
import { intlLocale, type T } from "@/lib/i18n";

const day = (value: string, t: T) => new Date(`${value}T12:00:00`).toLocaleDateString(intlLocale(t.locale), { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** The day-by-day plan read from the scope of work, with each day's task, and turning it into tasks. */
export function ProjectScheduleCard({ project, schedule, editable }: { project: number; schedule: ProjectSchedule; editable: boolean }) {
  const t = useT();
  const [state, convert, busy] = useActionState<DeliveryState>(convertScope.bind(null, project), {});
  const missing = schedule.entries.filter((entry) => !entry.task).length;
  return <Panel>
    <div className="panel-heading"><div><h2>{t("Execution schedule")}</h2>
      <p className="muted">{schedule.entries.length
        ? schedule.source === "summary" ? schedule.starts_on ? t("Read from the project summary. Day 1 is {date}.", { date: day(schedule.starts_on, t) }) : t("Read from the project summary. Add a start date to see the dates.") : schedule.starts_on ? t("Read from the scope of work. Day 1 is {date}.", { date: day(schedule.starts_on, t) }) : t("Read from the scope of work. Add a start date to see the dates.")
        : t("Write “Day 1: Demolition” style lines in the scope of work (Edit project) to plan the job day by day.")}</p></div>
      {editable && schedule.entries.length > 0 && <form action={convert}>
        <Button variant="primary" disabled={busy || missing === 0}><ListChecks size={16} aria-hidden="true" />{busy ? t("Creating…") : missing ? missing === 1 ? t("Create 1 task from scope") : t("Create {missing} tasks from scope", { missing }) : t("All days have tasks")}</Button>
      </form>}
    </div>
    {schedule.error && <p className="notice error" role="alert">{schedule.error}</p>}
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{t(state.message)}</p>}
    {schedule.entries.length > 0 && <ol className="scope-days">
      {schedule.entries.map((entry) => <li key={entry.name}>
        <div className="scope-day-head"><strong>{t("Day {day}", { day: entry.day })}</strong>{entry.date && <span className="muted">{day(entry.date, t)}</span>}
          {entry.task ? <Status value={entry.task.status} /> : <span className="pill pill-planned">{t("Not scheduled")}</span>}</div>
        <p>{entry.task ? <Link href={`/admin/tasks/${entry.task.id}`}>{entry.title}</Link> : entry.title}</p>
        {entry.details && <p className="delivery-text muted">{entry.details}</p>}
      </li>)}
    </ol>}
  </Panel>;
}
