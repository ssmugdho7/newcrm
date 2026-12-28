import Link from "@/platform/link";
import { DepartmentsPanel } from "@/components/support/departments";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import { ServicesPanel } from "@/components/support/services";
import type { Department, SupportService } from "@/lib/support";

export const generateMetadata = translatedTitle("Support departments");

/** Staff can see departments and their members; administrators change them. */
export default async function SupportDepartments() {
  const t = await getT();
  const user = await requireUser("staff");
  const editable = user.role === "admin";
  const [departments, services, staff] = await Promise.all([
    crmApi<{ data: Department[] }>("/support/departments"),
    crmApi<{ data: SupportService[] }>("/support/services"),
    editable ? crmApi<{ data: StaffMember[] }>("/staff") : Promise.resolve({ data: [] as StaffMember[] }),
  ]);
  return <>
    <Link href="/admin/support" className="back-link">{t("Back to support tickets")}</Link>
    <div className="page-heading"><div><h1>{t("Departments and services")}</h1><p>{t("Customers pick a department when they open a ticket. Its members see its tickets and hear about new ones.")}</p></div></div>
    <div className="contracts-page"><DepartmentsPanel departments={departments.data} staff={staff.data} editable={editable} />
    <ServicesPanel services={services.data} editable={editable} /></div>
  </>;
}
