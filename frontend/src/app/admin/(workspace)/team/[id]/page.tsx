import { CustomFields } from "@/components/custom-fields/custom-fields";
import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { EmployeeForm } from "@/components/team/employee-form";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import type { RecordNote } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";
import { PersonalDetailsForm } from "@/components/account/personal-details-form";
import type { PersonalDetails } from "@/lib/personal-details";
import { ApiError, crmApi, early, getT, requirePermission, translatedTitle } from "@/lib/api";
import type { TeamMember } from "@/lib/team";

export const generateMetadata = translatedTitle("Team member");

export default async function TeamMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requirePermission("hr.manage");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  early(`/team/${Number(id)}/personal-details`, `/record-notes?subject_type=staff&subject_id=${Number(id)}`, `/custom-field-values?record_type=staff&record_id=${Number(id)}`);
  const { data } = await crmApi<{ data: TeamMember }>(`/team/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const [{ data: personal }, { data: notes }] = await Promise.all([
    crmApi<{ data: PersonalDetails | null }>(`/team/${data.id}/personal-details`),
    crmApi<{ data: RecordNote[] }>(`/record-notes?subject_type=staff&subject_id=${data.id}`),
  ]);
  return <>
    <Link href="/admin/team" className="back-link">{t("Back to team and payroll")}</Link>
    <div className="page-heading"><div><h1>{data.name}</h1><p>{data.email}{data.disabled ? ` · ${t("Disabled")}` : ""}</p></div></div>
    <EmployeeForm key={data.record?.revision ?? 0} member={data.id} record={data.record} />
    <PersonalDetailsForm member={data.id} details={personal} own={false} />
    <NotesPanel subject={{ type: "staff", id: data.id }} notes={notes} now={requestTime()} />
    <CustomFields type="staff" id={data.id} />
  </>;
}
