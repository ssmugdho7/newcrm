import Link from "next/link";
import { notFound } from "next/navigation";
import { Brand } from "@/components/brand";
import { DeliveryPagination, DeliveryPanel, Status } from "@/components/delivery/list";
import { Button, DataTable, Panel } from "@/components/ui";
import { ApiError, crmApi, requireUser } from "@/lib/api";
import { recordId } from "@/lib/delivery-api";
import { pageNumber, type DeliveryPage, type PortalProject } from "@/lib/delivery";
import { ProjectMilestones } from "@/components/delivery/milestones";
import type { PublicMilestone } from "@/lib/milestones";
import { signOut } from "@/lib/actions";

export const metadata = { title: "My project" };
export default async function PortalProjectPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; milestone_page?: string }>;
}) {
  await requireUser("customer");
  const id = recordId((await params).id);
  const query = await searchParams;
  const page = pageNumber(query.page);
  const milestonePage = pageNumber(query.milestone_page);
  const href = `/portal/projects/${id}`;
  const { data: project, task_meta } = await crmApi<{
    data: PortalProject; task_meta: { current_page: number; last_page: number };
  }>(`/portal/projects/${id}?page=${page}`).catch((error: unknown) => {
    if (error instanceof ApiError && (error.status === 403 || error.status === 404)) notFound();
    throw error;
  });
  const milestones = await crmApi<DeliveryPage<PublicMilestone>>(`/portal/projects/${id}/milestones?milestone_page=${milestonePage}`);
  return <div className="portal">
    <header className="portal-header"><Brand /><form action={signOut.bind(null, "customer")}><Button>Sign out</Button></form></header>
    <main className="portal-main delivery-stack" id="main-content"><Link href="/portal">Back to your projects</Link>
      <div className="page-heading"><div><h1>{project.name}</h1><p><Status value={project.status} /></p></div></div>
      <DeliveryPanel><h2>Project summary</h2><p className="delivery-text">{project.summary}</p></DeliveryPanel>
      <Panel><div className="panel-heading"><h2>Project updates</h2></div>
        {project.tasks.length ? <DataTable label="Project updates">
          <thead><tr><th scope="col">Work item</th><th scope="col">Status</th><th scope="col">Due</th></tr></thead>
          <tbody>{project.tasks.map((task) => <tr key={task.id}><th scope="row">{task.name}</th><td><Status value={task.status} /></td>
            <td>{task.due_on ?? "—"}</td></tr>)}</tbody>
        </DataTable> : <p className="empty-state">Project updates will appear here when available.</p>}
        <DeliveryPagination result={{ ...task_meta, data: project.tasks, total: project.tasks.length }} href={href} query={{ milestone_page: String(milestonePage) }} />
      </Panel>
      <ProjectMilestones result={milestones} project={id} canManage={false} href={href} query={{ page: String(page) }} />
    </main>
  </div>;
}
