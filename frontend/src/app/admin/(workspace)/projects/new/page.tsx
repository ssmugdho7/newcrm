import Link from "next/link";
import { ProjectForm } from "@/components/delivery/forms";
import { DeliveryPanel } from "@/components/delivery/list";
import { requirePermission } from "@/lib/api";
import { deliveryRecord } from "@/lib/delivery-api";
import type { StaffMember } from "@/lib/crm";

export const metadata = { title: "New project" };
export default async function NewProjectPage() {
  await requirePermission("projects.manage");
  const [staff, accounts] = await Promise.all([
    deliveryRecord<StaffMember[]>("/staff"),
    deliveryRecord<StaffMember[]>("/project-account-options"),
  ]);
  return <><Link href="/admin/projects" className="back-link">Back to projects</Link>
    <div className="page-heading"><div><h1>New project</h1><p>Choose a customer account and project team.</p></div></div>
    <DeliveryPanel>{accounts.length ? <ProjectForm accounts={accounts} staff={staff} /> : <p>Create a customer account before starting a project.</p>}</DeliveryPanel>
  </>;
}
