import { CustomFields } from "@/components/custom-fields/custom-fields";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmployeeForm } from "@/components/team/employee-form";
import { ApiError, crmApi, requirePermission } from "@/lib/api";
import type { TeamMember } from "@/lib/team";

export const metadata = { title: "Team member" };

export default async function TeamMemberPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("hr.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data } = await crmApi<{ data: TeamMember }>(`/team/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <>
    <Link href="/admin/team" className="back-link">Back to team and payroll</Link>
    <div className="page-heading"><div><h1>{data.name}</h1><p>{data.email}{data.disabled ? " · Disabled" : ""}</p></div></div>
    <EmployeeForm key={data.record?.revision ?? 0} member={data.id} record={data.record} />
    <CustomFields type="staff" id={data.id} />
  </>;
}
