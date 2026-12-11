"use client";
import { useActionState } from "react";
import Link from "next/link";
import { ListChecks } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { Status } from "@/components/delivery/list";
import { convertScope, type DeliveryState } from "@/lib/delivery-actions";
import type { ProjectSchedule } from "@/lib/delivery";

const day = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** The day-by-day plan read from the scope of work, with each day's task, and turning it into tasks. */
export function ProjectScheduleCard({ project, schedule, editable }: { project: number; schedule: ProjectSchedule; editable: boolean }) {
  const [state, convert, busy] = useActionState<DeliveryState>(convertScope.bind(null, project), {});
  const missing = schedule.entries.filter((entry) => !entry.task).length;
  return <Panel>
    <div className="panel-heading"><div><h2>Execution schedule</h2>
      <p className="muted">{schedule.entries.length
        ? `Read from the ${schedule.source === "summary" ? "project summary" : "scope of work"}. ${schedule.starts_on ? `Day 1 is ${day(schedule.starts_on)}.` : "Add a start date to see the dates."}`
        : "Write “Day 1: Demolition” style lines in the scope of work (Edit project) to plan the job day by day."}</p></div>
      {editable && schedule.entries.length > 0 && <form action={convert}>
        <Button variant="primary" disabled={busy || missing === 0}><ListChecks size={16} aria-hidden="true" />{busy ? "Creating…" : missing ? `Create ${missing === 1 ? "1 task" : `${missing} tasks`} from scope` : "All days have tasks"}</Button>
      </form>}
    </div>
    {schedule.error && <p className="notice error" role="alert">{schedule.error}</p>}
    {state.message && <p className={state.saved ? "notice success" : "notice error"} role={state.saved ? "status" : "alert"}>{state.message}</p>}
    {schedule.entries.length > 0 && <ol className="scope-days">
      {schedule.entries.map((entry) => <li key={entry.name}>
        <div className="scope-day-head"><strong>Day {entry.day}</strong>{entry.date && <span className="muted">{day(entry.date)}</span>}
          {entry.task ? <Status value={entry.task.status} /> : <span className="pill pill-planned">Not scheduled</span>}</div>
        <p>{entry.task ? <Link href={`/admin/tasks/${entry.task.id}`}>{entry.title}</Link> : entry.title}</p>
        {entry.details && <p className="delivery-text muted">{entry.details}</p>}
      </li>)}
    </ol>}
  </Panel>;
}
