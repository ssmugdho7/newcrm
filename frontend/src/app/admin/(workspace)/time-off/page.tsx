import { Panel } from "@/components/ui";
import { RequestForm, TimeOffList } from "@/components/time-off/time-off";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import type { TimeOffList as List } from "@/lib/time-off";

export const generateMetadata = translatedTitle("Time off");

export default async function TimeOffPage() {
  const t = await getT();
  const user = await requireUser("staff");
  const [mine, review, upcoming, staff] = await Promise.all([
    crmApi<List>("/time-off?view=mine"),
    crmApi<List>("/time-off?view=review"),
    crmApi<List>("/time-off?view=upcoming"),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => [] as StaffMember[]),
  ]);
  const types = mine.meta.types;
  const toReview = review.data.filter((item) => item.user.id !== user.id || item.can_decide);
  return <div className="delivery-stack">
    <div className="page-heading"><div><p className="eyebrow">{t("Team")}</p><h1>{t("Time off")}</h1>
      <p>{mine.meta.can_approve ? t("Ask for time off, see who is out, and approve or decline requests.") : t("Ask for time off, see who is out, and follow your requests.")}</p></div></div>
    {(mine.meta.can_approve || toReview.length > 0) && <Panel><h2>{mine.meta.can_approve ? t("Waiting for your decision") : t("Requests you were told about")}</h2>
      <TimeOffList items={toReview} types={types} showPerson empty={t("Nothing is waiting.")} /></Panel>}
    <RequestForm types={types} staff={staff.filter((member) => member.id !== user.id)} />
    <Panel><h2>{t("Who is out")}</h2><TimeOffList items={upcoming.data} types={types} showPerson empty={t("No approved time off coming up.")} /></Panel>
    <Panel><h2>{t("My requests")}</h2><TimeOffList items={mine.data} types={types} empty={t("You haven't asked for time off yet.")} /></Panel>
  </div>;
}
