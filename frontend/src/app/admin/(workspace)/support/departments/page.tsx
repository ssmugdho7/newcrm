import Link from "next/link";
import { DepartmentsPanel } from "@/components/support/departments";
import { crmApi, requireUser } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import type { Department } from "@/lib/support";

export const metadata = { title: "Support departments" };

/** Staff can see departments and their members; administrators change them. */
export default async function SupportDepartments() {
  const user = await requireUser("staff");
  const editable = user.role === "admin";
  const [departments, staff] = await Promise.all([
    crmApi<{ data: Department[] }>("/support/departments"),
    editable ? crmApi<{ data: StaffMember[] }>("/staff") : Promise.resolve({ data: [] as StaffMember[] }),
  ]);
  return <>
    <Link href="/admin/support" className="back-link">Back to support tickets</Link>
    <div className="page-heading"><div><h1>Support departments</h1><p>Customers pick a department when they open a ticket. Its members see its tickets and hear about new ones.</p></div></div>
    <DepartmentsPanel departments={departments.data} staff={staff.data} editable={editable} />
  </>;
}
