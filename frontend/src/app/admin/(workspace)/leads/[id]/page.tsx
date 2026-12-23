import { RecordHistory } from "@/components/history/record-history";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus, Mail, Phone, Sun } from "lucide-react";
import { CallLogPanel } from "@/components/follow-up/call-log-panel";
import { PhonePanel } from "@/components/phone/phone-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { LeadStatusForm } from "@/components/lead-status-form";
import { Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { RecordAgreements } from "@/components/agreements/record-agreements";
import { can, initials, type Lead, type StaffMember, formatDate } from "@/lib/crm";
import { LeadAssigneesPanel, LeadDetailsPanel, LeadNotesPanel } from "@/components/lead-panels";
import { sourceName, statusName, usdWhole, type LeadNote } from "@/lib/leads";
import { leadCatalog } from "@/lib/leads-server";
import type { CallLog, Reminder } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";

export const generateMetadata = translatedTitle("Lead");

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ history?: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { data: lead, meta } = await crmApi<{ data: Lead; meta: { can_update: boolean } }>(`/leads/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const subject = { type: "lead" as const, id: lead.id };
  const [calls, reminders, staff, catalog, notes] = await Promise.all([
    crmApi<{ data: CallLog[] }>(`/call-logs?subject_type=lead&subject_id=${lead.id}`).then((r) => r.data),
    crmApi<{ data: Reminder[] }>(`/reminders?subject_type=lead&subject_id=${lead.id}`).then((r) => r.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((r) => r.data).catch(() => []),
    leadCatalog(),
    crmApi<{ data: LeadNote[] }>(`/leads/${lead.id}/notes`).then((r) => r.data),
  ]);
  const place = [lead.address, [lead.city, lead.state, lead.zip].filter(Boolean).join(", "), lead.country].filter(Boolean).join("\n");
  const custom = Object.entries(lead.custom_fields ?? {}).filter(([, value]) => value !== "");
  const now = requestTime();
  return <>
    <Link className="back-link" href="/admin/leads"><ArrowLeft size={16} /> {t("Back to leads")}</Link>
    <div className="page-heading lead-heading">
      <div className="lead-title"><span className={`avatar lead-avatar tone-${lead.id % 5}`} aria-hidden="true">{initials(lead.name)}</span>
        <div><p className="eyebrow">{lead.is_public ? `${t("Lead")} · ${t("Public")}` : t("Lead")} · {statusName(catalog, lead.status)}</p><h1>{lead.name}</h1>{(lead.title || lead.company) && <p>{[lead.title, lead.company].filter(Boolean).join(", ")}</p>}</div></div>
      <div className="calendar-tools">
        <LeadStatusForm lead={lead} catalog={catalog} />
        <Link className={buttonClass()} href={`/admin/calendar/new?lead=${lead.id}`}><CalendarPlus size={16} aria-hidden="true" />{t("Book appointment")}</Link>
        {can(user, "solar.manage") && <Link className={buttonClass()} href={`/admin/solar?lead=${lead.id}`}><Sun size={16} aria-hidden="true" />{t("Solar analysis")}</Link>}
        {can(user, "customers.manage") && lead.status !== "lost" && <Link className={buttonClass({ variant: "primary" })} href={`/admin/customers/convert/${lead.id}`}>{t("Convert to customer")}</Link>}
      </div>
    </div>
    <div className="task-layout">
      <div className="task-main">
        <LeadDetailsPanel key={JSON.stringify(lead)} lead={lead} catalog={catalog} editable={meta.can_update} />
        {lead.description && <Panel className="work-panel"><h2 className="visually-hidden">{t("Description")}</h2><p className="pre-line">{lead.description}</p></Panel>}
        <LeadNotesPanel leadId={lead.id} notes={notes} editable={meta.can_update} now={now} />
        <RecordAgreements kind="proposal" of="lead" id={lead.id} viewer={user} />
        <CallLogPanel subject={subject} calls={calls} phone={lead.phone} now={now} />
        <PhonePanel subject={subject} phone={lead.phone} />
      </div>
      <aside className="task-side">
        <Panel className="work-panel">
          <dl className="side-facts">
            {lead.phone && <div><dt><Phone size={14} aria-hidden="true" />{t("Phone")}</dt><dd><a href={`tel:${lead.phone}`}>{lead.phone}</a></dd></div>}
            {lead.email && <div><dt><Mail size={14} aria-hidden="true" />{t("Email")}</dt><dd><a href={`mailto:${lead.email}`}>{lead.email}</a></dd></div>}
            <div><dt>{t("Source")}</dt><dd>{sourceName(catalog, lead.source)}</dd></div>
            {lead.value_cents != null && <div><dt>{t("Value")}</dt><dd>{usdWhole(lead.value_cents)}</dd></div>}
            {lead.website && <div><dt>{t("Website")}</dt><dd>{lead.website}</dd></div>}
            {place && <div><dt>{t("Address")}</dt><dd className="pre-line">{place}</dd></div>}
            {(lead.tags ?? []).length > 0 && <div><dt>{t("Tags")}</dt><dd>{lead.tags!.join(", ")}</dd></div>}
            {custom.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            <div><dt>{t("Added")}</dt><dd>{formatDate(lead.created_at, t.locale)}</dd></div>
          </dl>
        </Panel>
        <LeadAssigneesPanel lead={lead} staff={staff} editable={meta.can_update} />
        <RemindersPanel subject={subject} reminders={reminders} staff={staff} viewerId={user.id} now={now} />
        <RecordHistory type="lead" id={lead.id} page={(await searchParams).history} href={`/admin/leads/${lead.id}`} />
      </aside>
    </div>
  </>;
}
