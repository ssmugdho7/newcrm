import { Panel } from "@/components/ui";
import { RequestForm, TimeOffList } from "@/components/time-off/time-off";
import { crmApi, requireUser } from "@/lib/api";
import type { StaffMember } from "@/lib/crm";
import type { TimeOffList as List } from "@/lib/time-off";

export const metadata = { title: "Time off" };

export default async function TimeOffPage() {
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
    <div className="page-heading"><div><p className="eyebrow">Team</p><h1>Time off</h1>
      <p>Ask for time off, see who is out, and {mine.meta.can_approve ? "approve or decline requests." : "follow your requests."}</p></div></div>
    {(mine.meta.can_approve || toReview.length > 0) && <Panel><h2>{mine.meta.can_approve ? "Waiting for your decision" : "Requests you were told about"}</h2>
      <TimeOffList items={toReview} types={types} showPerson empty="Nothing is waiting." /></Panel>}
    <RequestForm types={types} staff={staff.filter((member) => member.id !== user.id)} />
    <Panel><h2>Who is out</h2><TimeOffList items={upcoming.data} types={types} showPerson empty="No approved time off coming up." /></Panel>
    <Panel><h2>My requests</h2><TimeOffList items={mine.data} types={types} empty="You haven't asked for time off yet." /></Panel>
  </div>;
}
