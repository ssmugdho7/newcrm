import { UsersRound } from "lucide-react";
import { InviteStaffForm, StaffMemberCard, type PermissionItem, type StaffMember } from "@/components/account/staff-forms";
import { crmApi, getT, requireAdmin, translatedTitle } from "@/lib/api";

export const generateMetadata = translatedTitle("Staff");

export default async function StaffPage() {
  const t = await getT();
  const user = await requireAdmin();
  const { data, permissions } = await crmApi<{ data: StaffMember[]; permissions: PermissionItem[] }>("/staff-members");
  const active = data.filter((member) => member.active).length;
  return <>
    <div className="page-heading"><div><h1>{t("Staff")}</h1><p>{t("Invite teammates and choose which features each person can use. {active} active of {count}.", { active, count: data.length })}</p></div></div>
    <InviteStaffForm catalog={permissions} />
    <section className="staff-list" aria-label={t("Staff members")}>
      {data.length ? data.map((member) => <StaffMemberCard key={member.id} member={member} catalog={permissions} isSelf={member.id === user.id} />)
        : <div className="panel empty-state"><UsersRound size={28} /><h3>{t("No staff yet")}</h3></div>}
    </section>
  </>;
}
