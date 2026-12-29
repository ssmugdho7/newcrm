import { Later } from "@/platform/later";
import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { ArrowLeft, Mail, MapPin, Phone, UserCheck } from "lucide-react";
import { AgreementsTab, AppointmentsTab, TasksTab } from "@/components/customers/customer-tabs";
import { RecordNav, type RecordTab } from "@/components/customers/record-nav";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { CallLogPanel } from "@/components/follow-up/call-log-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { RecordHistory } from "@/components/history/record-history";
import { LeadActivityForm, LeadAssigneesPanel, LeadDetailsPanel, LeadNotesPanel } from "@/components/lead-panels";
import { LeadStatusForm } from "@/components/lead-status-form";
import { LeadMenu } from "@/components/leads/lead-menu";
import { PhonePanel } from "@/components/phone/phone-panel";
import { RecordFiles } from "@/components/record-files";
import { Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, formatDate, initials, type Lead, type StaffMember } from "@/lib/crm";
import { dateTime, type CallLog, type Reminder } from "@/lib/follow-up";
import { sourceName, statusName, statusPill, usdWhole, type LeadCatalog, type LeadNote } from "@/lib/leads";
import { leadCatalog } from "@/lib/leads-server";
import { rowsAhead } from "@/lib/record-rows";
import { requestTime } from "@/lib/work";

export const generateMetadata = translatedTitle("Lead");
type Counts = Partial<Record<string, number>>;

const staffList = () => crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []);

/** One lead, with the tabs of the legacy window at the side. Only the open one is read. */
export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const t = await getT();
  const [viewer, { id }, query] = await Promise.all([requireUser("staff"), params, searchParams]);
  if (!/^\d{1,15}$/.test(id)) notFound();
  const names: [string, string][][] = [
    [["profile", t("Profile")], ...(can(viewer, "sales.view") ? [["proposals", t("Proposals")] as [string, string]] : []), ["tasks", t("Tasks")], ["files", t("Files")]],
    [["reminders", t("Reminders")], ["notes", t("Notes")], ["appointments", t("Appointments")], ["calls", t("Calls and texts")], ["activity", t("Activity")]],
  ];
  const open = names.flat().find(([name]) => name === query.tab)?.[0] ?? "profile";
  const page = /^\d{1,5}$/.test(query.page ?? "") ? Math.max(1, Number(query.page)) : 1;
  early("/lead-catalog", `/leads/${id}`, open === "files" ? `/records/lead/${Number(id)}/files` : rowsAhead(open, { lead: { id: Number(id) } }, page),
    ...({ profile: ["/staff", `/custom-field-values?record_type=lead&record_id=${Number(id)}`], reminders: [`/reminders?subject_type=lead&subject_id=${Number(id)}`, "/staff"],
      notes: [`/leads/${Number(id)}/notes`], calls: [`/call-logs?subject_type=lead&subject_id=${Number(id)}`] }[open] ?? []));
  const catalog = await leadCatalog();
  const { data: lead, meta } = await crmApi<{ data: Lead; meta: { can_update: boolean; counts: Counts } }>(`/leads/${id}`).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const base = `/admin/leads/${lead.id}`, editable = meta.can_update;
  const groups: RecordTab[][] = names.map((group) => group.map(([name, label]) => ({ id: name, label, count: meta.counts[name] })));
  const lost = catalog.statuses.find(({ key }) => key === lead.status)?.outcome === "lost";
  const subject = { type: "lead" as const, id: lead.id }, now = requestTime();
  const place = [lead.address, lead.city, [lead.state, lead.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return <>
    <Link className="back-link no-print" href="/admin/leads"><ArrowLeft size={16} /> {t("Back to leads")}</Link>
    <header className="record-header">
      <span className={`avatar record-avatar tone-${lead.id % 5}`} aria-hidden="true">{initials(lead.name)}</span>
      <div className="record-name"><h1>{lead.name}</h1>
        {(lead.title || lead.company) && <p>{[lead.title, lead.company].filter(Boolean).join(", ")}</p>}
        <p className="pill-row">{!editable && <span className={statusPill(catalog, lead.status)}>{statusName(catalog, lead.status)}</span>}{lost && <span className="pill pill-lost">{t("Lost")}</span>}{lead.junk && <span className="pill pill-lost">{t("Junk")}</span>}{lead.is_public && <span className="pill">{t("Public")}</span>}
          {lead.customer && (can(viewer, "customers.manage") ? <Link className="pill pill-won" href={`/admin/customers/${lead.customer.id}`}>{t("Customer: {name}", { name: lead.customer.name })}</Link> : <span className="pill pill-won">{t("Customer: {name}", { name: lead.customer.name })}</span>)}</p>
        <p className="record-reach">{lead.phone && <a href={`tel:${lead.phone.replace(/[^+\d]/g, "")}`}><Phone size={14} aria-hidden="true" />{lead.phone}</a>}{lead.email && <a href={`mailto:${lead.email}`}><Mail size={14} aria-hidden="true" />{lead.email}</a>}
          {place && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`} target="_blank" rel="noopener noreferrer"><MapPin size={14} aria-hidden="true" />{place}<span className="visually-hidden"> {t("(opens in a new tab)")}</span></a>}</p></div>
      <div className="heading-actions no-print">
        {editable && <LeadStatusForm lead={lead} catalog={catalog} plus />}
        {can(viewer, "customers.manage") && !lead.customer && !lost && <Link className={buttonClass({ variant: "primary" })} href={`/admin/customers/convert/${lead.id}`}><UserCheck size={16} aria-hidden="true" />{t("Convert to customer")}</Link>}
        <LeadMenu lead={{ id: lead.id, name: lead.name, lost, junk: Boolean(lead.junk) }} editable={editable} canDelete={can(viewer, "leads.delete")} solar={can(viewer, "solar.manage")} /></div>
    </header>
    <div className="record-shell">
      <RecordNav label={t("Lead pages")} base={base} open={open} groups={groups} />
      <div className="record-sections"><Later key={open} rows={6}>
        {open === "profile" && <ProfileTab lead={lead} catalog={catalog} editable={editable} edit={query.edit === "1"} />}
        {open === "proposals" && <AgreementsTab lead={lead} viewer={viewer} page={page} kind="proposal" tab="proposals" />}
        {open === "tasks" && <TasksTab lead={lead} page={page} />}
        {open === "files" && <RecordFiles type="lead" id={lead.id} shareable={false} editable={editable} />}
        {open === "reminders" && <RemindersPanel subject={subject} reminders={(await crmApi<{ data: Reminder[] }>(`/reminders?subject_type=lead&subject_id=${lead.id}`)).data} staff={await staffList()} viewerId={viewer.id} now={now} />}
        {open === "notes" && <LeadNotesPanel leadId={lead.id} notes={(await crmApi<{ data: LeadNote[] }>(`/leads/${lead.id}/notes`)).data} editable={editable} now={now} />}
        {open === "appointments" && <AppointmentsTab lead={lead} viewer={viewer} page={page} />}
        {open === "calls" && <><CallLogPanel subject={subject} calls={(await crmApi<{ data: CallLog[] }>(`/call-logs?subject_type=lead&subject_id=${lead.id}`)).data} phone={lead.phone} now={now} /><PhonePanel subject={subject} phone={lead.phone} /></>}
        {open === "activity" && <>{editable && <LeadActivityForm leadId={lead.id} />}<RecordHistory type="lead" id={lead.id} page={query.history} href={`${base}?tab=activity`} /></>}
      </Later></div>
    </div>
  </>;
}

/** The three columns of the legacy profile: the person, the sale, and the rest. */
async function ProfileTab({ lead, catalog, editable, edit }: { lead: Lead; catalog: LeadCatalog; editable: boolean; edit: boolean }) {
  const t = await getT();
  const staff = await staffList();
  const dash = <span className="muted">—</span>;
  const website = lead.website && <a href={/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`} target="_blank" rel="noopener noreferrer nofollow">{lead.website.replace(/^https?:\/\//i, "")}</a>;
  const answers = Object.entries(lead.custom_fields ?? {}).filter(([, value]) => value !== "");
  const facts = (rows: [string, React.ReactNode][]) => <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || dash}</dd></div>)}</dl>;
  return <>
    <LeadDetailsPanel key={JSON.stringify(lead)} lead={lead} catalog={catalog} editable={editable} start={edit}>
      {facts([[t("Name"), lead.name], [t("Position"), lead.title], [t("Company"), lead.company], [t("Email"), lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a>], [t("Phone"), lead.phone && <a href={`tel:${lead.phone.replace(/[^+\d]/g, "")}`}>{lead.phone}</a>], [t("Website"), website],
        [t("Address"), lead.address], [t("City"), lead.city], [t("State"), lead.state], [t("ZIP code"), lead.zip], [t("Country"), lead.country]])}
      <h3>{t("General information")}</h3>
      {facts([[t("Status"), statusName(catalog, lead.status)], [t("Source"), sourceName(catalog, lead.source)], [t("Lead value"), lead.value_cents == null ? null : usdWhole(lead.value_cents)], [t("Language"), lead.language],
        [t("Assigned"), lead.assignees.length > 0 && [lead.assignees.map(({ name }) => name).join(", "), lead.assigned_at && formatDate(lead.assigned_at, t.locale)].filter(Boolean).join(" · ")], [t("Last contact"), lead.last_contacted_at ? dateTime(lead.last_contacted_at, t.locale) : null], [t("Created"), formatDate(lead.created_at, t.locale)], [t("Created by"), lead.created_by?.name], [t("Public"), lead.is_public ? t("Yes") : t("No")],
        [t("Tags"), lead.tags?.length ? <span className="pill-row">{lead.tags.map((tag) => <Link key={tag} className="pill" href={`/admin/leads?tag=${encodeURIComponent(tag)}`}>{tag}</Link>)}</span> : null]])}
      <h3>{t("Description")}</h3>
      <p className="delivery-text">{lead.description || <span className="muted">{t("No description yet.")}</span>}</p>
    </LeadDetailsPanel>
    <LeadAssigneesPanel lead={lead} staff={staff} editable={editable} />
    <CustomFields type="lead" id={lead.id} />
    {answers.length > 0 && <Panel className="record-facts"><div className="panel-heading"><h2>{t("Answers from the form")}</h2></div>{facts(answers)}</Panel>}
  </>;
}
