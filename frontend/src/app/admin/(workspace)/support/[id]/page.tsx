import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Fragment, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { CustomFields } from "@/components/custom-fields/custom-fields";
import { NotesPanel } from "@/components/follow-up/notes-panel";
import { RemindersPanel } from "@/components/follow-up/reminders-panel";
import { openTasks, RecordTasks, type RecordTask } from "@/components/record-tasks";
import { Conversation } from "@/components/support/conversation";
import { ReplyForm, TicketSettingsForm } from "@/components/support/forms";
import { OtherTickets, TicketMenu, TicketSelects } from "@/components/support/ticket-tools";
import { Tabs, type Tab } from "@/components/tabs";
import { RecordTags } from "@/components/tags/record-tags";
import { Panel } from "@/components/ui";
import { ApiError, crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, formatDate, type StaffMember } from "@/lib/crm";
import type { DeliveryPage } from "@/lib/delivery";
import type { RecordNote, Reminder } from "@/lib/follow-up";
import { ticketId, ticketPage, type DepartmentOption, type StaffTicket, type SupportService, type TicketDetail } from "@/lib/support";
import { requestTime } from "@/lib/work";
import styles from "@/components/support/support.module.css";

export const generateMetadata = translatedTitle("Support ticket");

/** One ticket, with the legacy tabs over the conversation: answer, note, reminders, the person's other tickets, tasks and settings. */
export default async function SupportTicket({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string; tab?: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const [{ id: param }, query] = await Promise.all([params, searchParams]);
  const id = ticketId(param);
  if (id === null) notFound();
  const about = `subject_type=ticket&subject_id=${id}`, record = `record_type=ticket&record_id=${id}`;
  early(`/support/tickets/${id}?page=${ticketPage(query)}`, `/record-notes?${about}`, `/reminders?${about}`, `/tasks?ticket=${id}&per_page=100`, "/staff", can(user, "support.manage") && "/support/departments", "/support/services",
    `/record-tags/record?${record}`, `/custom-field-values?${record}`, "/record-tags?record_type=ticket");
  const { data: ticket, replies, meta } = await crmApi<Omit<TicketDetail, "data"> & { data: StaffTicket }>(`/support/tickets/${id}?page=${ticketPage(query)}`).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const manage = can(user, "support.manage"), subject = { type: "ticket" as const, id }, now = requestTime();
  const [notes, reminders, tasks, staff, departments, services, projects] = await Promise.all([
    crmApi<{ data: RecordNote[] }>(`/record-notes?subject_type=ticket&subject_id=${id}`).then((result) => result.data),
    crmApi<{ data: Reminder[] }>(`/reminders?subject_type=ticket&subject_id=${id}`).then((result) => result.data),
    crmApi<DeliveryPage<RecordTask>>(`/tasks?ticket=${id}&per_page=100`).then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
    manage ? crmApi<{ data: DepartmentOption[] }>("/support/departments").then((result) => result.data) : [],
    crmApi<{ data: SupportService[] }>("/support/services").then((result) => result.data),
    ticket.customer ? crmApi<{ data: { id: number; name: string }[] }>(`/projects?customer=${ticket.customer.id}&per_page=100`).then((result) => result.data).catch(() => []) : [],
  ]);
  const customers = can(user, "customers.manage");
  const facts: [string, ReactNode][] = [
    [t("Contact"), <Fragment key="contact">{customers && ticket.customer && ticket.contact_id ? <Link href={`/admin/customers/${ticket.customer.id}/contacts/${ticket.contact_id}`}>{ticket.contact}</Link> : ticket.contact ?? t("Unknown")}{ticket.contact_email && <small><a href={`mailto:${ticket.contact_email}`}>{ticket.contact_email}</a></small>}{ticket.guest && <small>{t("No contact in the CRM. Answers go by email.")}</small>}</Fragment>],
    ...(ticket.customer ? [[t("Customer"), customers ? <Link key="customer" href={`/admin/customers/${ticket.customer.id}`}>{ticket.customer.name}</Link> : ticket.customer.name] as [string, ReactNode]] : []),
    [t("Department"), ticket.department?.name], [t("Service"), ticket.service?.name],
    [t("Project"), ticket.project && <Link key="project" href={`/admin/projects/${ticket.project.id}`}>{ticket.project.name}</Link>],
    [t("Assigned to"), ticket.assignees.map(({ name }) => name).join(", ") || t("Unassigned")],
    ...(ticket.cc.length ? [[t("Copy to (CC)"), ticket.cc.join(", ")] as [string, ReactNode]] : []),
    [t("Created"), formatDate(ticket.created_at, t.locale)], [t("Last reply"), ticket.last_reply_at ? formatDate(ticket.last_reply_at, t.locale) : t("No reply yet")],
  ];
  const tabs: Tab[] = [
    { id: "reply", label: t("Add a reply"), content: <Panel className={styles.block}><h2>{t("Add a reply")}</h2>{ticket.status === "closed" ? <p className="muted">{t("This ticket is closed.")} {!ticket.merged && t("Change its status to reopen the conversation.")}</p>
      : <ReplyForm area="staff" id={id} articles={can(user, "knowledge_base.view")} copies={ticket.cc} context={{ contact: ticket.contact, company: ticket.customer?.name, subject: ticket.subject, ticketId: id, signature: user.name }} />}</Panel> },
    { id: "notes", label: t("Notes"), count: notes.length, content: <NotesPanel subject={subject} notes={notes} now={now} /> },
    { id: "reminders", label: t("Reminders"), count: reminders.filter(({ done }) => !done).length, content: <RemindersPanel subject={subject} reminders={reminders} staff={staff} viewerId={user.id} now={now} /> },
    { id: "other", label: t("Other tickets"), count: ticket.other_tickets.length, content: <OtherTickets ticket={ticket} /> },
    { id: "tasks", label: t("Tasks"), count: openTasks(tasks), content: <RecordTasks tasks={tasks} newHref={`/admin/tasks/new?ticket=${id}`} /> },
    ...(ticket.can_manage ? [{ id: "settings", label: t("Settings"), content: <Panel className={styles.block}><h2>{t("Ticket settings")}</h2>
      <TicketSettingsForm key={ticket.updated_at} ticket={ticket} staff={manage ? staff : undefined} departments={departments} services={services} projects={projects.map(({ id: job, name }) => ({ id: job, name }))} /></Panel> }] : []),
  ];
  return <>
    <Link href="/admin/support" className="back-link no-print"><ArrowLeft size={16} /> {t("Back to support tickets")}</Link>
    <div className="page-heading contract-heading"><div><p className="eyebrow">{t("Ticket #{id}", { id })}</p><h1 className={styles.ticketTitle}>{ticket.subject}</h1><p className="pill-row"><TicketSelects ticket={ticket} /></p></div>
      <div className="contract-actions no-print"><TicketMenu id={id} manage={manage} /></div></div>
    {ticket.merged_into && <p className="notice">{t("This ticket was merged into another one. Answer there:")} <Link href={`/admin/support/${ticket.merged_into.id}`}>#{ticket.merged_into.id} {ticket.merged_into.subject}</Link></p>}
    <div className="task-layout">
      <div className="task-main">
        <div className="document-tabs no-print"><Tabs label={t("More about this ticket")} tabs={tabs} start={query.tab} /></div>
        <Conversation ticket={id} replies={replies} meta={meta} files={ticket.attachments} base={`/admin/support/${id}`} newestFirst />
      </div>
      <aside className="task-side">
        <section className="panel task-facts" aria-label={t("Ticket details")}><dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || <span className="muted">—</span>}</dd></div>)}</dl></section>
        <RecordTags type="ticket" id={id} />
        <CustomFields type="ticket" id={id} />
      </aside>
    </div>
  </>;
}
