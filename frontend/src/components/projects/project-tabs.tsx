import Link from "@/platform/link";
import { ArrowRight, CalendarClock, Clock3, ListChecks, Pencil, Plus } from "lucide-react";
import { ProgressBar, ProjectStatusPill } from "./status-pill";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { DeliveryPagination, TaskTable } from "@/components/delivery/list";
import { ActivityTimeline, ProjectTimeSummary } from "@/components/delivery/project-activity";
import { ProjectScheduleCard } from "@/components/delivery/project-scope";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { ProjectVendors } from "@/components/purchasing/project-vendors";
import { RecordTags } from "@/components/tags/record-tags";
import { buttonClass, DataTable, Panel } from "@/components/ui";
import { crmApi, getT } from "@/lib/api";
import { can, formatDate, initials, type User } from "@/lib/crm";
import type { DeliveryPage, Project, ProjectSchedule, Task, TaskStatus } from "@/lib/delivery";
import { taskStatuses } from "@/lib/delivery";
import type { RecordNote, Reminder } from "@/lib/follow-up";
import { billingTypes, type ProjectOverview } from "@/lib/project-list";
import type { ProjectVendor } from "@/lib/purchasing";
import { formatDay, usd } from "@/lib/sales";
import { clock, formatMinutes, requestTime, type Activity, type ProjectTime } from "@/lib/work";

type Shared = { project: Project; viewer: User };
const dash = <span className="muted">—</span>;

/** What the project is and where it stands: the legacy Overview page. */
export async function OverviewTab({ project, viewer, overview, manage }: Shared & { overview: ProjectOverview; manage: boolean }) {
  const t = await getT();
  const base = `/admin/projects/${project.id}`;
  const { progress, days, minutes, money } = overview;
  const schedule = await crmApi<{ data: ProjectSchedule }>(`/projects/${project.id}/scope`).then((result) => result.data);
  const day = (value?: string | null) => value ? formatDay(value, undefined, t.locale) : dash;
  const fact = (label: string, value: React.ReactNode) => <div><dt>{label}</dt><dd>{value}</dd></div>;
  const used = days?.total ? Math.min(100, Math.max(0, Math.round((days.total - days.left) / days.total * 100))) : null;
  return <>
    <section className="project-glance" aria-label={t("Where it stands")}>
      <Panel><h2><ListChecks size={16} aria-hidden="true" />{t("Progress")}</h2><ProgressBar percent={progress.percent} label={t("Progress")} />
        <p className="muted">{progress.tasks ? <Link href={`${base}?tab=tasks`}>{t("{done} of {count} tasks done", { done: progress.done, count: progress.tasks })}</Link> : t("No tasks yet.")}{!progress.from_tasks && ` ${t("Set by hand.")}`}</p></Panel>
      <Panel><h2><CalendarClock size={16} aria-hidden="true" />{t("Time left")}</h2>
        {days ? <><p className={days.late ? "glance-number ink-red" : "glance-number"}>{days.left < 0 ? (days.left === -1 ? t("1 day over") : t("{count} days over", { count: -days.left })) : days.left === 1 ? t("1 day left") : t("{count} days left", { count: days.left })}</p>
          {used !== null && <span className="progress-track" aria-hidden="true"><span className={days.late ? "late" : undefined} style={{ width: `${used}%` }} /></span>}
          {days.total !== null && <p className="muted">{t("Out of {count} days", { count: days.total })}</p>}</> : <p className="muted">{t("No deadline set.")}</p>}</Panel>
      <Panel><h2><Clock3 size={16} aria-hidden="true" />{t("Hours")}</h2><p className="glance-number"><Link href={`${base}?tab=time`}>{formatMinutes(minutes.logged)}</Link>{project.estimated_hours ? <small className="muted"> / {t("{count} h planned", { count: Number(project.estimated_hours) })}</small> : null}</p>
        <p className="muted">{t("Billable {billable}, not on an invoice {open}", { billable: formatMinutes(minutes.billable), open: formatMinutes(minutes.unbilled) })}</p></Panel>
    </section>
    <Panel className="record-facts"><div className="panel-heading"><h2>{t("Project details")}</h2>{manage && <Link href={`${base}/edit`} className={buttonClass({ size: "compact" })}><Pencil size={15} aria-hidden="true" />{t("Edit project")}</Link>}</div>
      <dl>
        {fact(t("Project #"), project.id)}
        {fact(t("Customer"), can(viewer, "customers.manage") ? <Link href={`/admin/customers/${project.customer_account.id}`}>{project.customer_account.name}</Link> : project.customer_account.name)}
        {fact(t("Status"), <ProjectStatusPill status={project.project_status} phase={project.status} />)}
        {fact(t("Billing type"), t(billingTypes[project.billing_type]))}
        {money && project.billing_type === "fixed" && fact(t("Contract value"), project.cost_cents != null ? usd(project.cost_cents) : dash)}
        {money && project.billing_type === "project_hours" && fact(t("Hourly rate"), project.rate_cents != null ? usd(project.rate_cents) : dash)}
        {fact(t("Date created"), formatDate(project.created_at, t.locale))}
        {fact(t("Start date"), day(project.starts_on))}
        {fact(t("Deadline"), day(project.deadline_on))}
        {project.finished_on && fact(t("Finished"), day(project.finished_on))}
        {project.creator && fact(t("Created by"), project.creator.name)}
        {fact(t("Customer portal"), project.client_visible ? t("Visible in customer portal") : t("Staff only"))}
      </dl>
      <h3>{t("Project team")}</h3>
      {project.members?.length ? <ul className="member-list">{project.members.map((person) => <li key={person.id}><span className={`avatar tone-${person.id % 5}`} aria-hidden="true">{initials(person.name)}</span>{person.name}</li>)}</ul> : <p className="muted">{t("Unassigned")}</p>}
      <h3>{t("Description")}</h3>
      <p className="delivery-text">{project.summary || <span className="muted">{t("No description yet.")}</span>}</p>
      {project.scope_of_work && <details><summary>{t("Scope of work")}</summary><p className="delivery-text">{project.scope_of_work}</p></details>}
    </Panel>
    {money && <MoneyPanel base={base} money={money} sales={can(viewer, "sales.view")} />}
    {(schedule.entries.length > 0 || manage) && <ProjectScheduleCard project={project.id} schedule={schedule} editable={manage} />}
    <CustomFields type="project" id={project.id} />
    <RecordTags type="project" id={project.id} />
  </>;
}

async function MoneyPanel({ base, money, sales }: { base: string; money: NonNullable<ProjectOverview["money"]>; sales: boolean }) {
  const t = await getT();
  if (!sales || !money.expenses) return null;
  const { expenses } = money;
  const row = (label: string, cents: number | null | undefined, tab?: string) => <div><dt>{tab ? <Link href={`${base}?tab=${tab}`}>{label}</Link> : label}</dt><dd>{cents == null ? dash : usd(cents)}</dd></div>;
  return <Panel className="record-facts"><div className="panel-heading"><h2>{t("Money")}</h2></div><dl>
    {row(t("Contract value"), money.value_cents)}{row(t("Approved change orders"), money.approved_changes_cents, "changes")}{row(t("Invoiced"), money.invoiced_cents, "invoices")}{row(t("Paid"), money.paid_cents)}{row(t("Left to invoice"), money.left_cents)}
    {row(t("Total expenses"), expenses.total_cents, "expenses")}{row(t("Billable expenses"), expenses.billable_cents)}{row(t("Billed expenses"), expenses.billed_cents)}{row(t("Unbilled expenses"), expenses.unbilled_cents)}
    {row(t("Estimated margin"), money.margin_cents)}</dl>
    {money.margin_cents != null && <p className="field-hint">{t("Estimated margin is the contract value and approved change orders minus the expenses so far.")}</p>}</Panel>;
}

export async function ProjectTasksTab({ project, viewer, page, status }: Shared & { page: number; status: string }) {
  const t = await getT();
  const base = `/admin/projects/${project.id}`, chosen = Object.hasOwn(taskStatuses, status) ? status as TaskStatus : "";
  const result = await crmApi<DeliveryPage<Task>>(`/tasks?${new URLSearchParams({ project_id: String(project.id), page: String(page), ...(chosen ? { status: chosen } : {}) })}`);
  return <Panel><div className="panel-heading"><h2>{t("Project tasks")}</h2><div className="heading-actions"><Link href={`${base}?tab=timeline`} className={buttonClass({ size: "compact" })}>{t("Timeline")}<ArrowRight size={14} aria-hidden="true" /></Link>
    {can(viewer, "projects.manage") && <Link href={`/admin/tasks/new?project=${project.id}`} className={buttonClass({ variant: "primary", size: "compact" })}><Plus size={15} aria-hidden="true" />{t("New task")}</Link>}</div></div>
    <nav className="segmented tab-filter" aria-label={t("Show")}><Link href={`${base}?tab=tasks`} aria-current={chosen ? undefined : "page"}>{t("All")}</Link>{Object.entries(taskStatuses).map(([value, label]) => <Link key={value} href={`${base}?tab=tasks&status=${value}`} aria-current={chosen === value ? "page" : undefined}>{t(label)}</Link>)}</nav>
    <TaskTable tasks={result.data} inProject /><DeliveryPagination result={result} href={base} query={{ tab: "tasks", ...(chosen ? { status: chosen } : {}) }} /></Panel>;
}

/** Who worked, on what and for how long, with what is on an invoice already. */
export async function TimesheetsTab({ project }: Shared) {
  const t = await getT();
  const { data: time } = await crmApi<{ data: ProjectTime }>(`/projects/${project.id}/time`);
  const at = (iso: string) => <span className="nowrap">{formatDate(iso, t.locale)}, {clock(iso)}</span>;
  return <><ProjectTimeSummary time={time} />
    <Panel><div className="panel-heading"><h2>{t("Timesheets")}</h2></div>
      {time.entries.length ? <DataTable label={t("Timesheets")} className="rows-on-phone">
        <thead><tr><th scope="col">{t("Staff")}</th><th scope="col">{t("Task")}</th><th scope="col">{t("Start")}</th><th scope="col">{t("End")}</th><th scope="col">{t("Note")}</th><th scope="col" className="numeric">{t("Time")}</th></tr></thead>
        <tbody>{time.entries.map((entry) => <tr key={entry.id}><th scope="row">{entry.user ?? t("Former staff")}</th><td data-label={t("Task")}>{entry.task ? <Link className="wide-cell" href={`/admin/tasks/${entry.task.id}`}>{entry.task.name}</Link> : dash}</td><td data-label={t("Start")}>{at(entry.started_at)}</td>
          <td data-label={t("End")}>{entry.ended_at ? at(entry.ended_at) : <span className="pill pill-in_progress">{t("Running")}</span>}</td><td data-label={t("Note")}>{entry.note ?? dash}</td><td data-label={t("Time")} className="numeric">{formatMinutes(entry.minutes)}</td></tr>)}</tbody></DataTable>
        : <div className="empty-state"><p>{t("No time logged yet. Start a timer from any task.")}</p></div>}</Panel></>;
}

export async function ActivityTab({ project, limit }: Shared & { limit: number }) {
  const activity = await crmApi<{ data: Activity[]; meta: { total: number } }>(`/projects/${project.id}/activity?limit=${limit}`);
  return <ActivityTimeline items={activity.data} now={requestTime()} moreHref={activity.meta.total > activity.data.length && limit < 100 ? `/admin/projects/${project.id}?tab=activity&activity=${limit + 25}` : undefined} />;
}

export async function ProjectNotesTab({ project }: Shared) {
  const { data } = await crmApi<{ data: RecordNote[] }>(`/record-notes?subject_type=project&subject_id=${project.id}`);
  return <NotesPanel subject={{ type: "project", id: project.id }} notes={data} now={requestTime()} />;
}

export async function ProjectRemindersTab({ project, viewer }: Shared) {
  const { data } = await crmApi<{ data: Reminder[] }>(`/reminders?subject_type=project&subject_id=${project.id}`);
  return <RemindersPanel subject={{ type: "project", id: project.id }} reminders={data} staff={project.members ?? []} viewerId={viewer.id} now={requestTime()} />;
}

export async function VendorsTab({ project, viewer }: Shared) {
  const editable = can(viewer, "purchasing.manage");
  const [links, vendors] = await Promise.all([
    crmApi<{ data: ProjectVendor[] }>(`/projects/${project.id}/vendors`).then((result) => result.data),
    editable ? crmApi<{ data: { vendors: { id: number; name: string }[] } }>("/vendor-contracts/options").then((result) => result.data.vendors) : [],
  ]);
  return <ProjectVendors project={project.id} links={links} vendors={vendors} editable={editable} />;
}
