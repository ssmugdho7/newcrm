import Link from "@/platform/link";
import { DeliveryPanel } from "@/components/delivery/list";
import { CopyProjectForm } from "@/components/projects/copy-form";
import { crmApi, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import type { Project } from "@/lib/delivery";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import type { ProjectStatusOption } from "@/lib/project-list";
import { todayInNewYork } from "@/lib/sales";

export const generateMetadata = translatedTitle("Copy project");
export default async function CopyProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("projects.manage");
  const id = recordId((await params).id);
  const [project, accounts, statuses] = await Promise.all([
    deliveryRecord<Project>(`/projects/${id}`), deliveryRecord<StaffMember[]>("/project-account-options"), crmApi<{ data: ProjectStatusOption[] }>("/project-statuses").then((result) => result.data),
  ]);
  // An inactive customer isn't offered for new work, but its own project can still be copied for it.
  const customers = accounts.some((account) => account.id === project.customer_account.id) ? accounts : [project.customer_account, ...accounts];
  return <><Link href={`/admin/projects/${id}`} className="back-link">{t("Back to {title}", { title: project.name })}</Link>
    <div className="page-heading"><div><h1>{t("Copy project")}</h1><p>{t("A new project like {name}.", { name: project.name })}</p></div></div>
    <DeliveryPanel><CopyProjectForm project={{ id, name: project.name, customer: project.customer_account.id }} accounts={customers} statuses={statuses} today={todayInNewYork()} /></DeliveryPanel></>;
}
