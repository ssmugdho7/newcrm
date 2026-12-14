import { PortalCustomFields } from "@/components/custom-fields/custom-fields";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeliveryPagination, DeliveryPanel, Status } from "@/components/delivery/list";
import { DataTable, Panel } from "@/components/ui";
import { ApiError, crmApi, getT, requirePortal, translatedTitle } from "@/lib/api";
import { recordId } from "@/lib/delivery-api";
import { pageNumber, type DeliveryPage, type PortalProject } from "@/lib/delivery";
import { ProjectMilestones } from "@/components/delivery/milestones";
import type { PublicMilestone } from "@/lib/milestones";
import { FieldPanel } from "@/components/field/field-panel";
import type { FieldRecords } from "@/lib/field";
import { formatDay } from "@/lib/sales";

export const generateMetadata = translatedTitle("My project");
export default async function PortalProjectPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; milestone_page?: string }>;
}) {
  const user = await requirePortal("projects");
  const t = await getT();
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
  const [milestones, field] = await Promise.all([
    crmApi<DeliveryPage<PublicMilestone>>(`/portal/projects/${id}/milestones?milestone_page=${milestonePage}`),
    crmApi<{ data: FieldRecords }>(`/portal/projects/${id}/field`).then((result) => result.data),
  ]);
  return <div className="delivery-stack"><Link href="/portal" className="back-link">{t("Back to your projects")}</Link>
      <div className="page-heading"><div><h1>{project.name}</h1><p><Status value={project.status} t={t} /></p></div></div>
      <DeliveryPanel><h2>{t("Project summary")}</h2><p className="delivery-text">{project.summary}</p></DeliveryPanel>
      <PortalCustomFields type="project" id={id} t={t} />
      <Panel><div className="panel-heading"><h2>{t("Project updates")}</h2></div>
        {project.tasks.length ? <DataTable label={t("Project updates")}>
          <thead><tr><th scope="col">{t("Work item")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Due")}</th></tr></thead>
          <tbody>{project.tasks.map((task) => <tr key={task.id}><th scope="row">{task.name}</th><td><Status value={task.status} t={t} /></td>
            <td>{task.due_on ? formatDay(task.due_on.slice(0, 10), undefined, t.locale) : "—"}</td></tr>)}</tbody>
        </DataTable> : <p className="empty-state">{t("Project updates will appear here when available.")}</p>}
        <DeliveryPagination result={{ ...task_meta, data: project.tasks, total: project.tasks.length }} href={href} query={{ milestone_page: String(milestonePage) }} t={t} />
      </Panel>
      <ProjectMilestones result={milestones} project={id} canManage={false} href={href} query={{ page: String(page) }} t={t} />
      <FieldPanel area="portal" project={id} records={field} viewer={{ id: user.id, name: user.name }} t={t} />
  </div>;
}
