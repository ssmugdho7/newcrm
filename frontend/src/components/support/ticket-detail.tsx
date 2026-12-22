import { RecordTags } from "@/components/tags/record-tags";
import Link from "next/link";
import { Paperclip } from "lucide-react";
import { notFound } from "next/navigation";
import { Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { ApiError, crmApi, getT, requireUser } from "@/lib/api";
import type { T } from "@/lib/i18n";
import { can, formatDate, type Area, type StaffMember } from "@/lib/crm";
import { fileSize, ticketId, ticketPage, ticketPriorities, ticketStatuses, type Attachment, type DepartmentOption, type TicketDetail as Detail, type TicketQuery } from "@/lib/support";
import { trashTicket } from "@/lib/support-actions";
import { ManageTicketForm, ReplyForm } from "./forms";
import styles from "./support.module.css";

function Attachments({ ticket, files, t }: { ticket: number; files?: Attachment[]; t: T }) {
  if (!files?.length) return null;
  return <ul className={styles.attachments} aria-label={t("Attachments")}>
    {files.map((file) => <li key={file.id}><Paperclip size={14} aria-hidden="true" />
      <a href={`/support-attachment/${ticket}/${file.id}`} download>{file.name}</a> <span>{fileSize(file.size)}</span></li>)}
  </ul>;
}

export async function TicketDetail({ area, param, query }: { area: Area; param: string; query: TicketQuery }) {
  const user = await requireUser(area);
  const t = await getT();
  const id = ticketId(param);
  if (id === null) notFound();
  const { data: ticket, replies, meta } = await crmApi<Detail>(`/support/tickets/${id}?page=${ticketPage(query)}`).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const staff = can(user, "support.manage") ? (await crmApi<{ data: StaffMember[] }>("/staff")).data : undefined;
  const departments = staff ? (await crmApi<{ data: DepartmentOption[] }>("/support/departments")).data : undefined;
  const root = area === "staff" ? "/admin/support" : "/portal/support";
  const laterPage = meta.current_page > 1 ? Math.min(meta.current_page - 1, meta.last_page) : undefined;
  return <div className={styles.stack}>
    <div><Link href={root} className="back-link">{t("Back to support tickets")}</Link>
      <div className="page-heading"><div><p className="eyebrow">{t("Ticket #{id}", { id: ticket.id })}</p><h1 className={styles.ticketTitle}>{ticket.subject}</h1></div></div>
      <div className={styles.conditions}><span className="pill">{t(ticketStatuses[ticket.status])}</span>
        <span className={`pill priority-${ticket.priority}`}>{t("{priority} priority", { priority: t(ticketPriorities[ticket.priority] ?? ticket.priority) })}</span>
        {ticket.department && <span>{ticket.department.name}</span>}
        {ticket.contact && <span>{t("Opened by {name}", { name: ticket.contact })}</span>}
        {area === "staff" && <span>{ticket.assignees?.length ? t("Assigned to {assigned_name}", { assigned_name: ticket.assignees.map(({ name }) => name).join(", ") }) : t("Unassigned")}</span>}
      </div>
    </div>
    <Panel className={styles.block}>
      <h2>{t("Conversation")}</h2>
      <ol className={styles.messages}>
        {replies.map((reply) => <li className={`${styles.message} ${reply.from_staff ? styles.staff : ""}`} key={reply.id}>
          <div className={styles.messageHeading}><strong>{reply.author}</strong><time dateTime={reply.created_at}>{formatDate(reply.created_at, t.locale)}</time></div>
          <p>{t(reply.message)}</p>
          <Attachments ticket={ticket.id} files={reply.attachments} t={t} />
        </li>)}
      </ol>
      {ticket.attachments?.length ? <div className={styles.earlier}><h3>{t("Files from the original ticket")}</h3><Attachments ticket={ticket.id} files={ticket.attachments} t={t} /></div> : null}
      {(laterPage || meta.current_page < meta.last_page) && <nav aria-label={t("Conversation pages")} className="pager portal-pager">
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={`${root}/${id}?page=${meta.current_page + 1}`}>{t("Older messages")}</Link>}
        {laterPage && <Link className={buttonClass({ size: "compact" })} href={`${root}/${id}?page=${laterPage}`}>{t("Newer messages")}</Link>}
      </nav>}
    </Panel>
    {ticket.status !== "closed" && <Panel className={styles.block}><h2>{t("Add a reply")}</h2><ReplyForm area={area} id={ticket.id} context={area === "staff" ? { contact: ticket.contact, subject: ticket.subject, ticketId: ticket.id, signature: user.name } : undefined} /></Panel>}
    {ticket.status === "closed" && <p className="notice">{t("This ticket is closed.")} {area === "staff" ? t("Change its status to reopen the conversation.") : t("Open a new request if you still need help.")}</p>}
    {area === "staff" && <RecordTags type="ticket" id={ticket.id} />}
    {area === "staff" && <Panel className={styles.block}>
      <h2>{t("Manage ticket")}</h2>
      <ManageTicketForm key={`${ticket.status}-${ticket.priority}-${ticket.assignees?.map(({ id: person }) => person).join()}-${ticket.department?.id}`} ticket={ticket} staff={staff} departments={departments} />
    </Panel>}
    {can(user, "support.manage") && <div><DeleteDialog label={t("Delete ticket")} title={t("Delete this ticket?")} description={t("The ticket and its conversation will move to Trash and can be restored by an administrator.")} action={trashTicket.bind(null, ticket.id)} quiet /></div>}
  </div>;
}
