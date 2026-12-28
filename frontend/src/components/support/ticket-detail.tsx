import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Panel } from "@/components/ui";
import { ApiError, crmApi, getT, requireUser } from "@/lib/api";
import { ticketId, ticketPage, ticketPriorities, ticketStatuses, type TicketDetail as Detail, type TicketQuery } from "@/lib/support";
import { Conversation } from "./conversation";
import { ReplyForm } from "./forms";
import styles from "./support.module.css";

/** A customer's own ticket in the portal. Staff have a page of their own. */
export async function TicketDetail({ param, query }: { param: string; query: TicketQuery }) {
  await requireUser("customer");
  const t = await getT();
  const id = ticketId(param);
  if (id === null) notFound();
  const { data: ticket, replies, meta } = await crmApi<Detail>(`/support/tickets/${id}?page=${ticketPage(query)}`).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  const root = "/portal/support";
  return <div className={styles.stack}>
    <div><Link href={root} className="back-link">{t("Back to support tickets")}</Link>
      <div className="page-heading"><div><p className="eyebrow">{t("Ticket #{id}", { id: ticket.id })}</p><h1 className={styles.ticketTitle}>{ticket.subject}</h1></div></div>
      <div className={styles.conditions}><span className={`pill pill-${ticket.status}`}>{t(ticketStatuses[ticket.status])}</span>
        <span className={`pill priority-${ticket.priority}`}>{t("{priority} priority", { priority: t(ticketPriorities[ticket.priority] ?? ticket.priority) })}</span>
        {ticket.department && <span>{ticket.department.name}</span>}
        {ticket.contact && <span>{t("Opened by {name}", { name: ticket.contact })}</span>}
      </div>
    </div>
    {ticket.merged_into && <p className="notice">{t("The team joined this request with another one.")} <Link href={`${root}/${ticket.merged_into.id}`}>#{ticket.merged_into.id} {ticket.merged_into.subject}</Link></p>}
    <Conversation ticket={ticket.id} replies={replies} meta={meta} files={ticket.attachments} base={`${root}/${id}`} />
    {ticket.status !== "closed" && <Panel className={styles.block}><h2>{t("Add a reply")}</h2><ReplyForm area="customer" id={ticket.id} /></Panel>}
    {ticket.status === "closed" && !ticket.merged_into && <p className="notice">{t("This ticket is closed.")} {t("Open a new request if you still need help.")}</p>}
  </div>;
}
