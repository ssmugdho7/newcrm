import Link from "@/platform/link";
import { MessageSquare, Plus } from "lucide-react";
import { Button, buttonClass, DataTable, Panel } from "@/components/ui";
import { crmApi, getT, requireUser } from "@/lib/api";
import { formatDate, type Page } from "@/lib/crm";
import { ticketPage, ticketPriorities, ticketStatuses, type Ticket, type TicketQuery } from "@/lib/support";

/** A customer's own tickets in the portal. Staff have a page of their own. */
export async function TicketList({ query }: { query: TicketQuery }) {
  await requireUser("customer");
  const t = await getT();
  const root = "/portal/support";
  const status = typeof query.status === "string" && Object.hasOwn(ticketStatuses, query.status) ? query.status : "";
  const priority = typeof query.priority === "string" && Object.hasOwn(ticketPriorities, query.priority) ? query.priority : "";
  const filters = (page: number) => new URLSearchParams({ page: String(page), ...(status ? { status } : {}), ...(priority ? { priority } : {}) });
  const { data, meta } = await crmApi<Page<Ticket>>(`/support/tickets?${filters(ticketPage(query))}`);
  const pageHref = (page: number) => `${root}?${filters(page)}`;
  return <>
    <div className="page-heading"><div><h1>{t("Support tickets")}</h1><p>{t("Ask the team for help and follow your requests.")}</p></div>
      <div className="heading-actions"><Link className={buttonClass({ variant: "primary" })} href={root + "/new"}><Plus size={16} /> {t("New ticket")}</Link></div>
    </div>
    <Panel>
      <form action={root} className="filter-bar">
        <select name="status" aria-label={t("Ticket status filter")} defaultValue={status}>
          <option value="">{t("All statuses")}</option>
          {Object.entries(ticketStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select>
        <select name="priority" aria-label={t("Ticket priority filter")} defaultValue={priority}>
          <option value="">{t("All priorities")}</option>
          {Object.entries(ticketPriorities).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select>
        <Button>{t("Apply filters")}</Button>
      </form>
      {data.length ? <DataTable label={t("Support tickets")} className="rows-on-phone">
        <thead><tr><th scope="col">{t("Ticket")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Priority")}</th><th scope="col">{t("Department")}</th><th scope="col">{t("Updated")}</th></tr></thead>
        <tbody>{data.map((ticket) => <tr key={ticket.id}>
          <th scope="row"><Link href={`${root}/${ticket.id}`}>#{ticket.id} {ticket.subject}</Link></th>
          <td><span className={`pill pill-${ticket.status}`}>{t(ticketStatuses[ticket.status])}</span></td>
          <td><span className={`pill priority-${ticket.priority}`}>{t(ticketPriorities[ticket.priority] ?? ticket.priority)}</span></td>
          <td data-label={t("Department")}>{ticket.department?.name ?? <span className="muted">{t("None")}</span>}</td>
          <td data-label={t("Updated")}>{formatDate(ticket.updated_at, t.locale)}</td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><MessageSquare size={23} /><h2>{t("No tickets found")}</h2><p>{status || priority ? t("Try different filters.") : t("Support requests will appear here.")}</p></div>}
      {(meta.last_page > 1 || meta.current_page > 1) && <div className="table-footer">
        <span>{t("{count} tickets", { count: meta.total })}</span>
        <nav className="pager" aria-label={t("Ticket pages")}>
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(Math.min(meta.current_page - 1, meta.last_page))}>{t("Previous")}</Link>}
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>{t("Next")}</Link>}
        </nav>
      </div>}
    </Panel>
  </>;
}
