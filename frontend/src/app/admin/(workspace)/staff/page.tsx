import { UsersRound } from "lucide-react";
import { InviteStaffForm, StaffMemberCard, type PermissionItem, type StaffMember } from "@/components/account/staff-forms";
import { crmApi, requireAdmin } from "@/lib/api";

export const metadata = { title: "Staff" };

export default async function StaffPage() {
  const user = await requireAdmin();
  const { data, permissions } = await crmApi<{ data: StaffMember[]; permissions: PermissionItem[] }>("/staff-members");
  const active = data.filter((member) => member.active).length;
  return <>
    <div className="page-heading"><div><h1>Staff</h1><p>Invite teammates and choose which features each person can use. {active} active of {data.length}.</p></div></div>
    <InviteStaffForm catalog={permissions} />
    <section className="staff-list" aria-label="Staff members">
      {data.length ? data.map((member) => <StaffMemberCard key={member.id} member={member} catalog={permissions} isSelf={member.id === user.id} />)
        : <div className="panel empty-state"><UsersRound size={28} /><h3>No staff yet</h3></div>}
    </section>
  </>;
}
