import Link from "next/link";
import { MessageSquare, Plus } from "lucide-react";
import { Button, DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import { formatDate, type Area, type Page } from "@/lib/crm";
import { ticketPage, ticketStatuses, type Ticket, type TicketQuery } from "@/lib/support";

export async function TicketList({ area, query }: { area: Area; query: TicketQuery }) {
  await requireUser(area);
  const staff = area === "staff";
  const root = staff ? "/admin/support" : "/portal/support";
  const status = typeof query.status === "string" && Object.hasOwn(ticketStatuses, query.status) ? query.status : "";
  const params = new URLSearchParams({ page: String(ticketPage(query)) });
  if (status) params.set("status", status);
  const { data, meta } = await crmApi<Page<Ticket>>(`/support/tickets?${params}`);
  function pageHref(page: number) {
    const params = new URLSearchParams({ page: String(page) });
    if (status) params.set("status", status);
    return `${root}?${params}`;
  }
  return <>
    <div className="page-heading"><div><h1>Support tickets</h1><p>{staff ? "Review and reply to customer requests." : "Ask the team for help and follow your requests."}</p></div>
      {!staff && <Link className={buttonClass({ variant: "primary" })} href={root + "/new"}><Plus size={16} /> New ticket</Link>}
    </div>
    <Panel>
      <form action={root} className="filter-bar">
        <select name="status" aria-label="Ticket status filter" defaultValue={status}>
          <option value="">All statuses</option>
          {Object.entries(ticketStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <Button>Apply filters</Button>
      </form>
      {data.length ? <DataTable label="Support tickets">
        <thead><tr><th scope="col">Ticket</th><th scope="col">Status</th>{staff && <><th scope="col">Contact</th><th scope="col">Assigned to</th></>}<th scope="col">Updated</th></tr></thead>
        <tbody>{data.map((ticket) => <tr key={ticket.id}>
          <th scope="row"><Link href={`${root}/${ticket.id}`}>#{ticket.id} {ticket.subject}</Link></th>
          <td><span className="pill">{ticketStatuses[ticket.status]}</span></td>
          {staff && <><td>{ticket.contact ?? "Unknown"}</td><td>{ticket.assigned_name ?? "Unassigned"}</td></>}
          <td>{formatDate(ticket.updated_at)}</td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><MessageSquare size={23} /><h2>No tickets found</h2><p>{status ? "Try a different status." : "Support requests will appear here."}</p></div>}
      {(meta.last_page > 1 || meta.current_page > 1) && <div className="table-footer">
        <span>{meta.total} tickets</span>
        <nav className="pager" aria-label="Ticket pages">
          {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={pageHref(Math.min(meta.current_page - 1, meta.last_page))}>Previous</Link>}
          {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={pageHref(meta.current_page + 1)}>Next</Link>}
        </nav>
      </div>}
    </Panel>
  </>;
}
