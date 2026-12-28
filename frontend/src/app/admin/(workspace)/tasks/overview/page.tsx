import Link from "@/platform/link";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, type StaffMember } from "@/lib/crm";
import { taskStatuses } from "@/lib/delivery";
import { shiftMonth } from "@/lib/follow-up";
import { intlLocale } from "@/lib/i18n";
import { formatDay, todayInNewYork } from "@/lib/sales";
import type { OverviewTask } from "@/lib/task-list";
import { formatMinutes } from "@/lib/work";

export const generateMetadata = translatedTitle("Tasks overview");
const base = "/admin/tasks/overview";

/** The legacy overview: what was on each person's plate in a month, whether it was finished on time, and the work put into it. */
export default async function TasksOverview({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  const viewer = await requireUser("staff");
  const query = await searchParams;
  const manage = can(viewer, "projects.manage"), today = todayInNewYork();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month ?? "") ? query.month! : today.slice(0, 7);
  const member = manage && /^\d{1,15}$/.test(query.member ?? "") ? query.member! : "", status = Object.hasOwn(taskStatuses, query.status ?? "") ? query.status! : "";
  const [{ data, meta }, staff] = await Promise.all([
    crmApi<{ data: OverviewTask[]; meta: { total: number } }>(`/tasks/overview?${new URLSearchParams({ month, ...(member && { member }), ...(status && { status }) })}`),
    manage ? crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []) : [],
  ]);
  const at = (to: string) => `${base}?${new URLSearchParams({ month: to, ...(member && { member }), ...(status && { status }) })}`;
  const name = new Intl.DateTimeFormat(intlLocale(t.locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));
  const dash = <span className="muted">—</span>, day = (value: string | null) => value ? <span className="nowrap">{formatDay(value, undefined, t.locale)}</span> : dash;
  // Somebody's task shows under each person on it, like the legacy page.
  const people = new Map<number, { name: string; tasks: OverviewTask[] }>();
  for (const task of data) for (const person of task.assignees.length ? task.assignees : [{ id: 0, name: t("Nobody assigned") }]) {
    if (member && person.id !== Number(member)) continue;
    if (!manage && person.id !== viewer.id) continue;
    if (!people.has(person.id)) people.set(person.id, { name: person.name, tasks: [] });
    people.get(person.id)!.tasks.push(task);
  }
  const groups = [...people.entries()].sort(([a, one], [b, two]) => a === 0 ? 1 : b === 0 ? -1 : one.name.localeCompare(two.name));
  const total = (tasks: OverviewTask[]) => tasks.reduce((sum, { minutes }) => sum + minutes, 0);
  return <div className="contracts-page">
    <Link className="back-link no-print" href="/admin/tasks"><ArrowLeft size={16} /> {t("Back to tasks")}</Link>
    <div className="page-heading"><div><h1>{t("Tasks overview")}</h1><p>{t("Tasks that started, were due or were finished in {month}.", { month: name })}</p></div></div>
    <div className="contract-tools no-print">
      <nav className="heading-actions" aria-label={t("Month")}><Link className={buttonClass()} href={at(shiftMonth(month, -1))} aria-label={t("Previous month")}><ChevronLeft size={16} /></Link><strong>{name}</strong><Link className={buttonClass()} href={at(shiftMonth(month, 1))} aria-label={t("Next month")}><ChevronRight size={16} /></Link></nav>
      <form action={base} className="overview-filter">
        <label className="field compact-field">{t("Month")}<input type="month" name="month" defaultValue={month} pattern="\d{4}-\d{2}" placeholder="2026-12" /></label>
        {manage && <label className="field compact-field">{t("Staff")}<select name="member" defaultValue={member}><option value="">{t("Everyone")}</option>{staff.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
        <label className="field compact-field">{t("Status")}<select name="status" defaultValue={status}><option value="">{t("All statuses")}</option>{Object.entries(taskStatuses).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
        <Button size="compact">{t("Show")}</Button>
      </form>
    </div>
    {meta.total > data.length && <p className="notice warning">{t("Only the first {count} of {total} tasks are shown. Choose one person to see the rest.", { count: data.length, total: meta.total })}</p>}
    {groups.length === 0 && <Panel><div className="empty-state"><h3>{t("No tasks in this month")}</h3><p>{t("Choose another month or person.")}</p></div></Panel>}
    <div className="record-sections">{groups.map(([id, person]) => <Panel key={id}>
      <div className="panel-heading"><h2>{person.name}</h2><span className="muted">{person.tasks.length === 1 ? t("1 task") : t("{count} tasks", { count: person.tasks.length })} · {t("{count} finished", { count: person.tasks.filter(({ status: state }) => state === "completed").length })} · {t("{count} late", { count: person.tasks.filter(({ on_time }) => on_time === false).length })} · {t("{time} logged", { time: formatMinutes(total(person.tasks)) })}</span></div>
      <DataTable label={t("Tasks of {name}", { name: person.name })} className="rows-on-phone">
        <thead><tr><th scope="col">{t("Task")}</th><th scope="col">{t("Start date")}</th><th scope="col">{t("Due date")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Finished on time")}</th><th scope="col" className="numeric">{t("Files")}</th><th scope="col" className="numeric">{t("Comments")}</th><th scope="col" className="numeric">{t("Checklist")}</th><th scope="col" className="numeric">{t("Logged time")}</th></tr></thead>
        <tbody>{person.tasks.map((task) => <tr key={task.id}><th scope="row"><Link href={`/admin/tasks/${task.id}`}>{task.name}</Link>{task.project && <span className="cell-note"><span className="muted">{t("Project")}: </span><Link href={`/admin/projects/${task.project.id}`}>{task.project.name}</Link></span>}</th>
          <td data-label={t("Start date")}>{day(task.starts_on)}</td><td data-label={t("Due date")}>{day(task.due_on)}</td><td data-label={t("Status")}><span className={`pill pill-${task.status}`}>{t(taskStatuses[task.status])}</span></td>
          <td data-label={t("Finished on time")}>{task.on_time === null ? dash : <span className={`pill ${task.on_time ? task.status === "completed" ? "pill-won" : "pill-planned" : "pill-lost"}`}>{task.on_time ? task.status === "completed" ? t("Yes") : t("Not due yet") : t("Late")}</span>}</td>
          <td data-label={t("Files")} className="numeric">{task.files || dash}</td><td data-label={t("Comments")} className="numeric">{task.comments || dash}</td><td data-label={t("Checklist")} className="numeric">{task.checklist ? `${task.checklist_done} / ${task.checklist}` : dash}</td><td data-label={t("Logged time")} className="numeric">{task.minutes ? formatMinutes(task.minutes) : dash}</td></tr>)}</tbody>
      </DataTable></Panel>)}</div>
  </div>;
}
