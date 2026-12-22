import Link from "next/link";
import { ProjectForm } from "@/components/delivery/forms";
import { DeliveryPanel } from "@/components/delivery/list";
import { getT, requirePermission, translatedTitle } from "@/lib/api";
import { deliveryRecord } from "@/lib/delivery-api";
import type { StaffMember } from "@/lib/crm";

export const generateMetadata = translatedTitle("New project");
export default async function NewProjectPage() {
  const t = await getT();
  await requirePermission("projects.manage");
  const [staff, accounts] = await Promise.all([
    deliveryRecord<StaffMember[]>("/staff"),
    deliveryRecord<StaffMember[]>("/project-account-options"),
  ]);
  return <><Link href="/admin/projects" className="back-link">{t("Back to projects")}</Link>
    <div className="page-heading"><div><h1>{t("New project")}</h1><p>{t("Choose a customer account and project team.")}</p></div></div>
    <DeliveryPanel>{accounts.length ? <ProjectForm accounts={accounts} staff={staff} /> : <p>{t("Create a customer account before starting a project.")}</p>}</DeliveryPanel>
  </>;
}
