import { RecordTags } from "@/components/tags/record-tags";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { Later } from "@/platform/later";
import Link from "@/platform/link";
import { Bell, CalendarDays, FolderOpen, Repeat, UsersRound } from "lucide-react";
import { TaskForm } from "@/components/delivery/forms";
import { RelatedLink } from "@/components/tasks/related";
import { TaskMenu } from "@/components/tasks/task-menu";
import { TaskPrioritySelect, TaskStatusSelect } from "@/components/tasks/task-selects";
import { RecordFiles } from "@/components/record-files";
import { FollowTask } from "@/components/delivery/follow-task";
import { DeliveryPanel } from "@/components/delivery/list";
import { ChecklistPanel, CommentsPanel, TimePanel } from "@/components/delivery/task-work";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import type { Reminder } from "@/lib/follow-up";
import { can, formatDate, initials, type StaffMember, type User } from "@/lib/crm";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import { repeatSummary, type Project, type Task } from "@/lib/delivery";
import { mayRelate } from "@/lib/task-list";
import { formatDay } from "@/lib/sales";
import { requestTime, type TaskWork, type TimeEntry } from "@/lib/work";

export const generateMetadata = translatedTitle("Task details");

const notices: Record<string, string> = { new: "Task created.", copy: "Task copied.", partly: "Task created, but a tag or file didn't make it. Add it below." };

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string; saved?: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const canManage = can(user, "projects.manage");
  const id = recordId((await params).id);
  const query = await searchParams;
  const record = `record_type=task&record_id=${id}`;
  early(`/tasks/${id}`, "/timer", "/staff", "/checklist-templates", `/reminders?subject_type=task&subject_id=${id}`, `/record-tags/record?${record}`, `/custom-field-values?${record}`, `/records/task/${id}/files`, "/record-tags?record_type=task");
  const [task, timer] = await Promise.all([
    deliveryRecord<Task & TaskWork>(`/tasks/${id}`),
    crmApi<{ data: TimeEntry | null }>("/timer").then((result) => result.data).catch(() => null),
  ]);
  const standalone = task.project_id === null;
  const canEdit = Boolean(task.can_edit);
  const followers = task.followers ?? [];
  const following = followers.some(({ id: follower }) => follower === user.id);
  const now = requestTime();
  return <div className="delivery-stack">
    {task.project ? <Link href={`/admin/projects/${task.project_id}`} className="back-link">{t("Back to {name}", { name: task.project.name })}</Link>
      : <Link href="/admin/tasks" className="back-link">{t("Back to tasks")}</Link>}
    <header className="page-heading"><div><p className="eyebrow">{t("Task")} #{task.id}</p><h1>{task.name}</h1>{task.about && <p><RelatedLink about={task.about} /></p>}
      <p className="pill-row"><TaskStatusSelect task={task} /><TaskPrioritySelect task={task} />{task.is_public && <span className="pill">{t("Public")}</span>}{task.billable && !standalone && <span className="pill">{t("Billable")}</span>}</p></div>
      <div className="heading-actions no-print"><TaskMenu task={task} copyable={standalone || canManage} /></div></header>
    {query.saved && notices[query.saved] && <p className={`notice ${query.saved === "partly" ? "warning" : "success"}`} role="status">{t(notices[query.saved])}</p>}
    <div className="task-layout">
      <div className="task-main">
        {task.description && <DeliveryPanel><h2>{t("Description")}</h2><p className="delivery-text">{task.description}</p></DeliveryPanel>}
        <Later rows={2}>
          <RecordTags type="task" id={id} />
          <CustomFields type="task" id={id} />
          <Checklist task={task} canManage={canManage} viewer={user} />
          <RecordFiles type="task" id={id} shareable={false} editable />
        </Later>
        <CommentsPanel taskId={id} projectId={task.project_id} comments={task.comments} now={now} />
      </div>
      <aside className="task-side">
        <section className="panel task-facts" aria-label={t("Task details")}>
          <dl>
            <div><dt><FolderOpen size={15} aria-hidden="true" />{t("Project")}</dt><dd>{task.project ? <Link href={`/admin/projects/${task.project_id}`}>{task.project.name}</Link> : t("None (standalone task)")}</dd></div>
            {task.customer_account && <div><dt>{t("Customer")}</dt><dd><Link href={`/admin/customers/${task.customer_account.id}`}>{task.customer_account.name}</Link></dd></div>}
            {task.lead && <div><dt>{t("Lead")}</dt><dd><Link href={`/admin/leads/${task.lead.id}`}>{task.lead.name}</Link></dd></div>}
            {task.creator && <div><dt>{t("Created by")}</dt><dd>{task.creator.name}</dd></div>}
            {task.milestone && <div><dt>{t("Milestone")}</dt><dd><Link href={`/admin/projects/${task.project_id}?tab=milestones`}>{task.milestone.name}</Link></dd></div>}
            {task.starts_on && <div><dt>{t("Start date")}</dt><dd>{formatDay(task.starts_on.slice(0, 10), undefined, t.locale)}</dd></div>}
            <div><dt><CalendarDays size={15} aria-hidden="true" />{t("Due")}</dt><dd>{task.due_on ? formatDay(task.due_on.slice(0, 10), undefined, t.locale) : t("Not scheduled")}</dd></div>
            <div><dt><UsersRound size={15} aria-hidden="true" />{t("Assigned")}</dt><dd>{task.assignees.length ? <span className="avatar-stack">{task.assignees.map((person) =>
              <span key={person.id} className={`avatar tone-${person.id % 5}`} title={person.name}>{initials(person.name)}</span>)}</span> : t("Unassigned")}
              {task.assignees.length > 0 && <small>{task.assignees.map(({ name }) => name).join(", ")}</small>}</dd></div>
            {repeatSummary(task, t) && <div><dt><Repeat size={15} aria-hidden="true" />{t("Repeats")}</dt><dd>{repeatSummary(task, t)}
              <small>{task.next_repeat_on ? t("Next copy on {date}", { date: formatDay(task.next_repeat_on.slice(0, 10), undefined, t.locale) }) : t("No more copies")}</small></dd></div>}
            {task.completed_at && <div><dt>{t("Finished")}</dt><dd>{formatDate(task.completed_at, t.locale)}</dd></div>}
            {task.recurring_parent_id && <div><dt><Repeat size={15} aria-hidden="true" />{t("Repeat of")}</dt><dd><Link href={`/admin/tasks/${task.recurring_parent_id}`}>{t("The original task")}</Link></dd></div>}
            <div><dt><Bell size={15} aria-hidden="true" />{t("Followers")}</dt><dd>{followers.length ? followers.map(({ name }) => name).join(", ") : t("None")}</dd></div>
          </dl>
          <FollowTask taskId={id} following={following} />
          <p className="task-visibility">{task.client_visible ? t("Visible to the customer in their portal") : task.is_public ? t("Public: every staff member can see it") : standalone ? t("Seen by its creator, assignees, followers and project managers") : t("Staff only")}</p>
        </section>
        <TimePanel taskId={id} projectId={task.project_id} entries={task.time.entries} total={task.time.total_minutes} running={timer} now={now} />
        <Later rows={2}><Reminders task={task} viewer={user} now={now} /></Later>
      </aside>
    </div>
    {canEdit && (canManage || standalone) && <DeliveryPanel><details id="edit" className="no-print" open={query.edit === "1"}><summary>{t("Edit task")}</summary><Later rows={4}><EditTask task={task} viewer={user} /></Later></details></DeliveryPanel>}
  </div>;
}

const staffList = () => crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []);

async function Checklist({ task, canManage, viewer }: { task: Task & TaskWork; canManage: boolean; viewer: User }) {
  const [staff, saved] = await Promise.all([
    staffList(),
    crmApi<{ data: { id: number; body: string; can_delete: boolean }[] }>("/checklist-templates").then((result) => result.data).catch(() => []),
  ]);
  return <ChecklistPanel taskId={task.id} projectId={task.project_id} items={task.checklist} canManage={canManage} viewerId={viewer.id} people={staff} saved={saved} />;
}

async function Reminders({ task, viewer, now }: { task: Task; viewer: User; now: number }) {
  const reminders = await crmApi<{ data: Reminder[] }>(`/reminders?subject_type=task&subject_id=${task.id}`).then((result) => result.data).catch(() => []);
  return <RemindersPanel subject={{ type: "task", id: task.id }} reminders={reminders} staff={task.assignees} viewerId={viewer.id} now={now} />;
}

/** The team and the milestones come from the task's project. */
async function EditTask({ task, viewer }: { task: Task & TaskWork; viewer: User }) {
  const [project, plan] = task.project_id === null ? [null, null] : await Promise.all([
    deliveryRecord<Project>(`/projects/${task.project_id}`),
    crmApi<{ data: { milestones: { id: number; name: string }[] } }>(`/projects/${task.project_id}/gantt`),
  ]);
  return <TaskForm task={task} projectId={project?.id ?? null} staff={project ? project.members ?? [] : await staffList()} related={task.about} relatedKinds={mayRelate(viewer, false)}
    milestones={plan?.data.milestones ?? []} money={can(viewer, "projects.manage") || can(viewer, "sales.view")} />;
}
