import Link from "@/platform/link";
import { DeliveryPanel } from "@/components/delivery/list";
import { ProjectInvoiceForm } from "@/components/projects/invoice-form";
import { getT, requirePermission, translatedTitle } from "@/lib/api";
import type { Project } from "@/lib/delivery";
import { deliveryRecord, recordId } from "@/lib/delivery-api";
import type { ProjectBillables } from "@/lib/project-list";

export const generateMetadata = translatedTitle("Invoice project");
export default async function InvoiceProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("sales.manage");
  const id = recordId((await params).id);
  const [project, billables] = await Promise.all([deliveryRecord<Project>(`/projects/${id}`), deliveryRecord<ProjectBillables>(`/projects/${id}/billables`)]);
  return <><Link href={`/admin/projects/${id}`} className="back-link">{t("Back to {title}", { title: project.name })}</Link>
    <div className="page-heading"><div><h1>{t("Invoice project")}</h1><p>{project.name}, {project.customer_account.name}</p></div></div>
    <DeliveryPanel><ProjectInvoiceForm project={id} billables={billables} /></DeliveryPanel></>;
}
