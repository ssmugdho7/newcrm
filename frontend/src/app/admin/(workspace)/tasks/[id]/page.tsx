import { can } from "@/lib/crm";
import Link from "next/link";
import { DeleteDialog } from "@/components/delete-dialog";
import { TaskForm, TaskStatusForm } from "@/components/delivery/forms";
import { DeliveryPanel, Status } from "@/components/delivery/list";
import { requireUser } from "@/lib/api";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import { deleteDeliveryRecord } from "@/lib/delivery-actions";
import type { Project, Task } from "@/lib/delivery";

export const metadata = { title: "Task details" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("staff");
  const id = recordId((await params).id);
  const task = await deliveryRecord<Task>(`/tasks/${id}`);
  const project = can(user, "projects.manage") ? await deliveryRecord<Project>(`/projects/${task.project_id}`) : null;
  return <div className="delivery-stack"><Link href={`/admin/projects/${task.project_id}`} className="back-link">Back to {task.project.name}</Link>
    <div className="page-heading"><div><h1>{task.name}</h1><p><Status value={task.status} /></p></div>
      {can(user, "projects.manage") && <DeleteDialog label="Delete task" title="Move this task to Trash?"
        description="The task will disappear from staff and customer views until it is restored."
        action={deleteDeliveryRecord.bind(null, "tasks", id)} />}</div>
    <DeliveryPanel>
      <p>Due: {task.due_on?.slice(0, 10) ?? "Not scheduled"}</p>
      <p>Assigned staff: {task.assignees.map(({ name }) => name).join(", ") || "Unassigned"}</p>
      {task.description && <p className="delivery-text">{task.description}</p>}
    </DeliveryPanel>
    {project ? <DeliveryPanel><h2>Edit task</h2><TaskForm task={task} projectId={project.id} staff={project.members ?? []} /></DeliveryPanel>
      : task.assignees.some(({ id }) => id === user.id) && <DeliveryPanel><TaskStatusForm task={task} /></DeliveryPanel>}
  </div>;
}
