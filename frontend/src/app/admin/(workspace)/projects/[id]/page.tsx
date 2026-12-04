import Link from "next/link";
import { DeleteDialog } from "@/components/delete-dialog";
import { ProjectForm, TaskForm } from "@/components/delivery/forms";
import { DeliveryPanel, DeliveryPagination, Status, TaskTable } from "@/components/delivery/list";
import { ProjectMilestones } from "@/components/delivery/milestones";
import type { Milestone } from "@/lib/milestones";
import { Panel } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import { pageNumber, type DeliveryPage, type Project, type Task } from "@/lib/delivery";
import { deleteDeliveryRecord } from "@/lib/delivery-actions";
import { can, type StaffMember } from "@/lib/crm";

export const metadata = { title: "Project details" };
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string; milestone_page?: string }> }) {
  const user = await requireUser("staff");
  const canManage = can(user, "projects.manage");
  const id = recordId((await params).id);
  const query = await searchParams;
  const page = pageNumber(query.page);
  const milestonePage = pageNumber(query.milestone_page);
  const href = `/admin/projects/${id}`;
  const project = await deliveryRecord<Project>(`/projects/${id}`);
  const [tasks, milestones, staff] = await Promise.all([
    crmApi<DeliveryPage<Task>>(`/tasks?project_id=${id}&page=${page}`),
    crmApi<DeliveryPage<Milestone>>(`/projects/${id}/milestones?milestone_page=${milestonePage}`),
    canManage ? deliveryRecord<StaffMember[]>("/staff") : Promise.resolve([]),
  ]);
  return <div className="delivery-stack"><Link href="/admin/projects" className="back-link">Back to projects</Link>
    <div className="page-heading"><div><h1>{project.name}</h1><p>{project.customer_account.name} · <Status value={project.status} /></p></div>
      {canManage && <DeleteDialog label="Delete project" title="Move this project to Trash?"
        description="The project, tasks and milestones will disappear from the active workspace. Restore the project to make its active items available again."
        action={deleteDeliveryRecord.bind(null, "projects", id)} />}</div>
    <DeliveryPanel><h2>Summary</h2><p className="delivery-text">{project.summary}</p>
      <p>Project team: {project.members?.map(({ name }) => name).join(", ") || "Unassigned"}</p>
      <p>{project.client_visible ? "Visible in customer portal" : "Staff only"}</p></DeliveryPanel>
    <Panel><div className="panel-heading"><h2>Project tasks</h2></div>
      <TaskTable tasks={tasks.data} /><DeliveryPagination result={tasks} href={href} query={{ milestone_page: String(milestonePage) }} /></Panel>
    <ProjectMilestones result={milestones} project={id} canManage={canManage} href={href} query={{ page: String(page) }} />
    {canManage && <>
      <DeliveryPanel><details><summary>Create task</summary><TaskForm projectId={id} staff={project.members ?? []} /></details></DeliveryPanel>
      <DeliveryPanel><details><summary>Edit project</summary><ProjectForm project={project} staff={staff} /></details></DeliveryPanel>
    </>}
  </div>;
}
