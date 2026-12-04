import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus, Mail, Phone } from "lucide-react";
import { CallLogPanel } from "@/components/follow-up/call-log-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { LeadStatusForm } from "@/components/lead-status-form";
import { Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, requireUser } from "@/lib/api";
import { can, initials, leadSources, type Lead, type StaffMember } from "@/lib/crm";
import type { CallLog, Reminder } from "@/lib/follow-up";
import { formatDay } from "@/lib/sales";
import { requestTime } from "@/lib/work";

export const metadata = { title: "Lead" };

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("staff");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const lead = await crmApi<{ data: Lead }>(`/leads/${id}`).then((r) => r.data).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const subject = { type: "lead" as const, id: lead.id };
  const [calls, reminders, staff] = await Promise.all([
    crmApi<{ data: CallLog[] }>(`/call-logs?subject_type=lead&subject_id=${lead.id}`).then((r) => r.data),
    crmApi<{ data: Reminder[] }>(`/reminders?subject_type=lead&subject_id=${lead.id}`).then((r) => r.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((r) => r.data).catch(() => []),
  ]);
  const now = requestTime();
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> Back to leads</Link>
    <div className="page-heading lead-heading">
      <div className="lead-title"><span className={`avatar lead-avatar tone-${lead.id % 5}`} aria-hidden="true">{initials(lead.name)}</span>
        <div><p className="eyebrow">Lead</p><h1>{lead.name}</h1></div></div>
      <div className="calendar-tools">
        <LeadStatusForm lead={lead} />
        <Link className={buttonClass()} href={`/admin/calendar/new?lead=${lead.id}`}><CalendarPlus size={16} aria-hidden="true" />Book appointment</Link>
        {can(user, "customers.manage") && lead.status !== "lost" && <Link className={buttonClass({ variant: "primary" })} href={`/admin/customers/convert/${lead.id}`}>Convert to customer</Link>}
      </div>
    </div>
    <div className="task-layout">
      <div className="task-main">
        <CallLogPanel subject={subject} calls={calls} phone={lead.phone} now={now} />
      </div>
      <aside className="task-side">
        <Panel className="work-panel">
          <dl className="side-facts">
            {lead.phone && <div><dt><Phone size={14} aria-hidden="true" />Phone</dt><dd><a href={`tel:${lead.phone}`}>{lead.phone}</a></dd></div>}
            {lead.email && <div><dt><Mail size={14} aria-hidden="true" />Email</dt><dd><a href={`mailto:${lead.email}`}>{lead.email}</a></dd></div>}
            <div><dt>Source</dt><dd>{leadSources[lead.source] ?? lead.source}</dd></div>
            <div><dt>Assigned</dt><dd>{lead.assignees.map((a) => a.name).join(", ") || "Unassigned"}</dd></div>
            <div><dt>Added</dt><dd>{formatDay(lead.created_at.slice(0, 10))}</dd></div>
          </dl>
        </Panel>
        <RemindersPanel subject={subject} reminders={reminders} staff={staff} viewerId={user.id} now={now} />
      </aside>
    </div>
  </>;
}
