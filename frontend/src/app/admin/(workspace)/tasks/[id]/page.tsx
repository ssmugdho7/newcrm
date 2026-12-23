import { RecordTags } from "@/components/tags/record-tags";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import Link from "next/link";
import { Bell, CalendarDays, FolderOpen, Repeat, UsersRound } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { TaskForm, TaskStatusForm } from "@/components/delivery/forms";
import { FollowTask } from "@/components/delivery/follow-task";
import { DeliveryPanel, Status } from "@/components/delivery/list";
import { ChecklistPanel, CommentsPanel, TimePanel } from "@/components/delivery/task-work";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { Reminder } from "@/lib/follow-up";
import { can, initials, type StaffMember } from "@/lib/crm";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import { deleteDeliveryRecord } from "@/lib/delivery-actions";
import { repeatSummary, taskPriorities, type Project, type Task } from "@/lib/delivery";
import { formatDay } from "@/lib/sales";
import { requestTime, type TaskWork, type TimeEntry } from "@/lib/work";

export const generateMetadata = translatedTitle("Task details");

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const canManage = can(user, "projects.manage");
  const id = recordId((await params).id);
  const [task, timer, reminders] = await Promise.all([
    deliveryRecord<Task & TaskWork>(`/tasks/${id}`),
    crmApi<{ data: TimeEntry | null }>("/timer").then((result) => result.data).catch(() => null),
    crmApi<{ data: Reminder[] }>(`/reminders?subject_type=task&subject_id=${id}`).then((result) => result.data).catch(() => []),
  ]);
  const standalone = task.project_id === null;
  const project = canManage && !standalone ? await deliveryRecord<Project>(`/projects/${task.project_id}`) : null;
  // The creator of a standalone to-do can edit it; project tasks need projects.manage.
  const canEdit = canManage || (standalone && task.created_by === user.id);
  const staffOptions = standalone && canEdit ? (await crmApi<{ data: StaffMember[] }>("/staff")).data : project?.members ?? [];
  const milestones = project ? (await crmApi<{ data: { milestones: { id: number; name: string }[] } }>(`/projects/${project.id}/gantt`)).data.milestones : [];
  const assigned = task.assignees.some(({ id: assignee }) => assignee === user.id);
  const followers = task.followers ?? [];
  const following = followers.some(({ id: follower }) => follower === user.id);
  const now = requestTime();
  return <div className="delivery-stack">
    {task.project ? <Link href={`/admin/projects/${task.project_id}`} className="back-link">{t("Back to {name}", { name: task.project.name })}</Link>
      : <Link href="/admin/tasks" className="back-link">{t("Back to tasks")}</Link>}
    <div className="page-heading"><div><p className="eyebrow">{t("Task")}</p><h1>{task.name}</h1><p className="pill-row"><Status value={task.status} />{task.priority && task.priority !== "medium" && <span className={`pill priority-${task.priority}`}>{t(taskPriorities[task.priority])}</span>}</p></div>
      {canEdit && <DeleteDialog label={t("Delete task")} title={t("Move this task to Trash?")}
        description={t("The task will disappear from staff and customer views until it is restored.")}
        action={deleteDeliveryRecord.bind(null, "tasks", id)} />}</div>
    <div className="task-layout">
      <div className="task-main">
        {task.description && <DeliveryPanel><h2>{t("Description")}</h2><p className="delivery-text">{task.description}</p></DeliveryPanel>}
        <RecordTags type="task" id={id} />
        <CustomFields type="task" id={id} />
        <ChecklistPanel taskId={id} projectId={task.project_id} items={task.checklist} canManage={canManage} viewerId={user.id} />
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
            {task.recurring_parent_id && <div><dt><Repeat size={15} aria-hidden="true" />{t("Repeat of")}</dt><dd><Link href={`/admin/tasks/${task.recurring_parent_id}`}>{t("The original task")}</Link></dd></div>}
            <div><dt><Bell size={15} aria-hidden="true" />{t("Followers")}</dt><dd>{followers.length ? followers.map(({ name }) => name).join(", ") : t("None")}</dd></div>
          </dl>
          <FollowTask taskId={id} following={following} />
          {!canEdit && assigned && <div className="task-status-form"><TaskStatusForm task={task} /></div>}
          <p className="task-visibility">{task.client_visible ? t("Visible to the customer in their portal") : standalone ? t("Seen by its creator, assignees, followers and project managers") : t("Staff only")}</p>
        </section>
        <TimePanel taskId={id} projectId={task.project_id} entries={task.time.entries} total={task.time.total_minutes} running={timer} now={now} />
        <RemindersPanel subject={{ type: "task", id }} reminders={reminders} staff={task.assignees} viewerId={user.id} now={now} />
      </aside>
    </div>
    {canEdit && (project || standalone) && <DeliveryPanel><details><summary>{t("Edit task")}</summary><TaskForm task={task} projectId={project?.id ?? null} staff={staffOptions} milestones={milestones} money={canManage || can(user, "sales.view")} /></details></DeliveryPanel>}
  </div>;
}
