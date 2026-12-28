import Link from "@/platform/link";
import { ProjectForm } from "@/components/delivery/forms";
import { DeliveryPanel } from "@/components/delivery/list";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import type { Project } from "@/lib/delivery";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import type { ProjectStatusOption } from "@/lib/project-list";

export const generateMetadata = translatedTitle("Edit project");
export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("projects.manage");
  const id = recordId((await params).id);
  const [project, staff, statuses] = await Promise.all([
    deliveryRecord<Project>(`/projects/${id}`), deliveryRecord<StaffMember[]>("/staff"), crmApi<{ data: ProjectStatusOption[] }>("/project-statuses").then((result) => result.data),
  ]);
  return <><Link href={`/admin/projects/${id}`} className="back-link">{t("Back to {title}", { title: project.name })}</Link>
    <div className="page-heading"><div><h1>{t("Edit project")}</h1><p>{project.name}, {project.customer_account.name}</p></div></div>
    <DeliveryPanel><ProjectForm project={project} staff={staff} statuses={statuses} /></DeliveryPanel></>;
}
