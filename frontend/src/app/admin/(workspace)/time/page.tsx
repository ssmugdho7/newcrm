import Link from "@/platform/link";
import { ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { DeleteTimeEntryButton } from "@/components/delivery/task-work";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, type StaffMember } from "@/lib/crm";
import { clock, formatMinutes, type TimeEntry } from "@/lib/work";
import { intlLocale, type T } from "@/lib/i18n";

export const generateMetadata = translatedTitle("Timesheet");

const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(iso));
const addDays = (day: string, count: number) => {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
const label = (day: string, options: Intl.DateTimeFormatOptions, t: T) => new Intl.DateTimeFormat(intlLocale(t.locale), { ...options, timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));

export default async function Timesheet({ searchParams }: { searchParams: Promise<{ week?: string; person?: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const canManage = can(user, "projects.manage");
  const query = await searchParams;
  const today = dayKey(new Date().toISOString());
  const anchor = query.week && /^\d{4}-\d{2}-\d{2}$/.test(query.week) ? query.week : today;
  const weekday = (new Date(`${anchor}T12:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(anchor, -weekday);
  const sunday = addDays(monday, 6);
  const person = canManage && query.person && /^\d{1,15}$/.test(query.person) ? Number(query.person) : user.id;
  const [entries, staff] = await Promise.all([
    crmApi<{ data: TimeEntry[]; meta: { total_minutes: number } }>(`/time-entries?${new URLSearchParams({ from: addDays(monday, -1), to: addDays(sunday, 1), user: String(person) })}`),
    canManage ? crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []) : Promise.resolve([]),
  ]);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const byDay = new Map(days.map((day) => [day, [] as TimeEntry[]]));
  for (const entry of entries.data) byDay.get(dayKey(entry.started_at))?.push(entry);
  const totals = days.map((day) => (byDay.get(day) ?? []).reduce((sum, entry) => sum + entry.minutes, 0));
  const weekTotal = totals.reduce((sum, minutes) => sum + minutes, 0);
  const peak = Math.max(60, ...totals);
  const link = (week: string) => `/admin/time?${new URLSearchParams({ week, ...(person !== user.id ? { person: String(person) } : {}) })}`;
  const name = person === user.id ? t("Your") : t("{name}’s", { name: t(staff.find((member) => member.id === person)?.name ?? "Their") });
  return <>
    <div className="page-heading"><div><h1>{t("Timesheet")}</h1><p>{t("{name} time for {monday} – {sunday}.", { name, monday: label(monday, { month: "short", day: "numeric" }, t), sunday: label(sunday, { month: "short", day: "numeric", year: "numeric" }, t) })}</p></div>
      <div className="timesheet-tools">
        {canManage && staff.length > 0 && <form action="/admin/time" className="person-picker">
          <input type="hidden" name="week" value={monday} />
          <label className="compact-field">{t("Person")}<select name="person" defaultValue={person}>{staff.map((member) => <option key={member.id} value={member.id}>{member.id === user.id ? t("{name} (you)", { name: member.name }) : member.name}</option>)}</select></label>
          <button className="button secondary compact">{t("Show")}</button>
        </form>}
        <nav className="week-nav" aria-label={t("Week")}>
          <Link className={buttonClass({ size: "compact" })} href={link(addDays(monday, -7))} aria-label={t("Previous week")}><ChevronLeft size={15} /></Link>
          <Link className={buttonClass({ size: "compact" })} href={link(today)}>{t("This week")}</Link>
          <Link className={buttonClass({ size: "compact" })} href={link(addDays(monday, 7))} aria-label={t("Next week")}><ChevronRight size={15} /></Link>
        </nav>
      </div>
    </div>
    <Panel className="week-strip" aria-label={t("Hours per day")}>
      {days.map((day, index) => <a key={day} href={`#day-${day}`} className={`week-day${day === today ? " today" : ""}`}>
        <span className="week-bar"><span style={{ height: `${totals[index] / peak * 100}%` }} /></span>
        <strong>{totals[index] ? formatMinutes(totals[index]) : "—"}</strong><small>{label(day, { weekday: "short" }, t)} {label(day, { day: "numeric" }, t)}</small>
      </a>)}
      <div className="week-total"><Clock3 size={18} aria-hidden="true" /><strong>{formatMinutes(weekTotal)}</strong><small>{t("this week")}</small></div>
    </Panel>
    {weekTotal === 0 && <Panel className="empty-state"><Clock3 size={28} /><h3>{t("No time this week")}</h3><p>{t("Open a task and press Start timer, or log time manually.")}</p><Link className={buttonClass({ variant: "primary" })} href="/admin/tasks">{t("Go to tasks")}</Link></Panel>}
    {days.filter((day) => byDay.get(day)?.length).map((day) => <Panel key={day} className="day-group" id={`day-${day}`}>
      <header className="work-heading"><h2>{label(day, { weekday: "long", month: "short", day: "numeric" }, t)}</h2><span className="work-count">{formatMinutes(totals[days.indexOf(day)])}</span></header>
      <ul className="time-list wide">{byDay.get(day)!.map((entry) => <li key={entry.id}>
        <div><strong>{entry.task ? <Link href={`/admin/tasks/${entry.task.id}`}>{entry.task.name}</Link> : t("Removed task")}</strong>
          <small>{entry.project?.name} · {clock(entry.started_at)}{entry.ended_at ? `–${clock(entry.ended_at)}` : ` · ${t("running")}`}</small>{entry.note && <p>{entry.note}</p>}</div>
        <span className="time-amount">{entry.running ? <span className="pill pill-in_progress">{t("Running")}</span> : formatMinutes(entry.minutes)}</span>
        {entry.can_delete && !entry.running && <DeleteTimeEntryButton entryId={entry.id} label={t("Delete {time} on {name}", { time: formatMinutes(entry.minutes), name: entry.task?.name ?? "task" })} />}
      </li>)}</ul>
    </Panel>)}
  </>;
}
