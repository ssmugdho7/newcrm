import Link from "next/link";
import { CalendarDays, FolderOpen, UsersRound } from "lucide-react";
import { DeleteDialog } from "@/components/delete-dialog";
import { TaskForm, TaskStatusForm } from "@/components/delivery/forms";
import { DeliveryPanel, Status } from "@/components/delivery/list";
import { ChecklistPanel, CommentsPanel, TimePanel } from "@/components/delivery/task-work";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { crmApi, requireUser } from "@/lib/api";
import type { Reminder } from "@/lib/follow-up";
import { can, initials } from "@/lib/crm";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import { deleteDeliveryRecord } from "@/lib/delivery-actions";
import type { Project, Task } from "@/lib/delivery";
import { formatDay } from "@/lib/sales";
import { requestTime, type TaskWork, type TimeEntry } from "@/lib/work";

export const metadata = { title: "Task details" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("staff");
  const canManage = can(user, "projects.manage");
  const id = recordId((await params).id);
  const [task, timer, reminders] = await Promise.all([
    deliveryRecord<Task & TaskWork>(`/tasks/${id}`),
    crmApi<{ data: TimeEntry | null }>("/timer").then((result) => result.data).catch(() => null),
    crmApi<{ data: Reminder[] }>(`/reminders?subject_type=task&subject_id=${id}`).then((result) => result.data).catch(() => []),
  ]);
  const project = canManage ? await deliveryRecord<Project>(`/projects/${task.project_id}`) : null;
  const assigned = task.assignees.some(({ id: assignee }) => assignee === user.id);
  const now = requestTime();
  return <div className="delivery-stack">
    <Link href={`/admin/projects/${task.project_id}`} className="back-link">Back to {task.project.name}</Link>
    <div className="page-heading"><div><p className="eyebrow">Task</p><h1>{task.name}</h1><p><Status value={task.status} /></p></div>
      {canManage && <DeleteDialog label="Delete task" title="Move this task to Trash?"
        description="The task will disappear from staff and customer views until it is restored."
        action={deleteDeliveryRecord.bind(null, "tasks", id)} />}</div>
    <div className="task-layout">
      <div className="task-main">
        {task.description && <DeliveryPanel><h2>Description</h2><p className="delivery-text">{task.description}</p></DeliveryPanel>}
        <ChecklistPanel taskId={id} projectId={task.project_id} items={task.checklist} canManage={canManage} viewerId={user.id} />
        <CommentsPanel taskId={id} projectId={task.project_id} comments={task.comments} now={now} />
      </div>
      <aside className="task-side">
        <section className="panel task-facts" aria-label="Task details">
          <dl>
            <div><dt><FolderOpen size={15} aria-hidden="true" />Project</dt><dd><Link href={`/admin/projects/${task.project_id}`}>{task.project.name}</Link></dd></div>
            <div><dt><CalendarDays size={15} aria-hidden="true" />Due</dt><dd>{task.due_on ? formatDay(task.due_on.slice(0, 10)) : "Not scheduled"}</dd></div>
            <div><dt><UsersRound size={15} aria-hidden="true" />Assigned</dt><dd>{task.assignees.length ? <span className="avatar-stack">{task.assignees.map((person) =>
              <span key={person.id} className={`avatar tone-${person.id % 5}`} title={person.name}>{initials(person.name)}</span>)}</span> : "Unassigned"}
              {task.assignees.length > 0 && <small>{task.assignees.map(({ name }) => name).join(", ")}</small>}</dd></div>
          </dl>
          {!canManage && assigned && <div className="task-status-form"><TaskStatusForm task={task} /></div>}
          <p className="task-visibility">{task.client_visible ? "Visible to the customer in their portal" : "Staff only"}</p>
        </section>
        <TimePanel taskId={id} projectId={task.project_id} entries={task.time.entries} total={task.time.total_minutes} running={timer} now={now} />
        <RemindersPanel subject={{ type: "task", id }} reminders={reminders} staff={task.assignees} viewerId={user.id} now={now} />
      </aside>
    </div>
    {project && <DeliveryPanel><details><summary>Edit task</summary><TaskForm task={task} projectId={project.id} staff={project.members ?? []} /></details></DeliveryPanel>}
  </div>;
}
