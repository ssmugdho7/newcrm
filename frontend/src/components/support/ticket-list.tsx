import { TagFilter } from "@/components/tags/tag-filter";
import { tagParam } from "@/lib/record-tags";
import Link from "next/link";
import { MessageSquare, MessageSquareText, Plus, Search, Users } from "lucide-react";
import { Button, DataTable, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requireUser } from "@/lib/api";
import { can, formatDate, type Area, type Page } from "@/lib/crm";
import { ticketPage, ticketPriorities, ticketStatuses, type DepartmentOption, type Ticket, type TicketQuery } from "@/lib/support";

export async function TicketList({ area, query }: { area: Area; query: TicketQuery }) {
  const user = await requireUser(area);
  const staff = area === "staff";
  const t = await getT();
  const root = staff ? "/admin/support" : "/portal/support";
  const status = typeof query.status === "string" && Object.hasOwn(ticketStatuses, query.status) ? query.status : "";
  const priority = typeof query.priority === "string" && Object.hasOwn(ticketPriorities, query.priority) ? query.priority : "";
  const tag = staff ? tagParam(query.tag) : "";
  const search = staff && typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const department = staff && typeof query.department === "string" && /^\d{1,15}$/.test(query.department) ? query.department : "";
  const departments = staff ? (await crmApi<{ data: DepartmentOption[] }>("/support/departments")).data : [];
  function filters(page: number) {
    const params = new URLSearchParams({ page: String(page) });
    if (status) params.set("status", status);
    if (priority) params.set("priority", priority);
    if (department) params.set("department", department);
    if (tag) params.set("tag", tag);
    if (search) params.set("q", search);
    return params;
  }
  const { data, meta } = await crmApi<Page<Ticket>>(`/support/tickets?${filters(ticketPage(query))}`);
  const pageHref = (page: number) => `${root}?${filters(page)}`;
  return <>
    <div className="page-heading"><div><h1>{t("Support tickets")}</h1><p>{staff ? t("Review and reply to customer requests.") : t("Ask the team for help and follow your requests.")}</p></div>
      <div className="heading-actions">{staff && <Link className={buttonClass()} href="/admin/support/departments"><Users size={16} aria-hidden="true" /> {t("Departments")}</Link>}{staff && <Link className={buttonClass()} href="/admin/support/replies"><MessageSquareText size={16} aria-hidden="true" /> {t("Saved replies")}</Link>}
        {(!staff || can(user, "support.manage")) && <Link className={buttonClass({ variant: "primary" })} href={root + "/new"}><Plus size={16} /> {t("New ticket")}</Link>}</div>
    </div>
    <Panel>
      <form action={root} className="filter-bar">
        {staff && <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">{t("Search tickets")}</span><input name="q" maxLength={100} defaultValue={search} placeholder={t("Search subject, number or customer…")} /></label>}
        <select name="status" aria-label={t("Ticket status filter")} defaultValue={status}>
          <option value="">{t("All statuses")}</option>
          {Object.entries(ticketStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select>
        <select name="priority" aria-label={t("Ticket priority filter")} defaultValue={priority}>
          <option value="">{t("All priorities")}</option>
          {Object.entries(ticketPriorities).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select>
        {departments.length > 0 && <select name="department" aria-label={t("Department filter")} defaultValue={department}>
          <option value="">{t("All departments")}</option>
          {departments.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>}
        {staff && <TagFilter list="ticket" value={tag} />}
        <Button>{t("Apply filters")}</Button>
      </form>
      {data.length ? <DataTable label={t("Support tickets")} className="rows-on-phone">
        <thead><tr><th scope="col">{t("Ticket")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Priority")}</th><th scope="col">{t("Department")}</th>{staff && <><th scope="col">{t("Contact")}</th><th scope="col">{t("Assigned to")}</th></>}<th scope="col">{t("Updated")}</th></tr></thead>
        <tbody>{data.map((ticket) => <tr key={ticket.id}>
          <th scope="row"><Link href={`${root}/${ticket.id}`}>#{ticket.id} {ticket.subject}</Link></th>
          <td><span className="pill">{t(ticketStatuses[ticket.status])}</span></td>
          <td><span className={`pill priority-${ticket.priority}`}>{t(ticketPriorities[ticket.priority] ?? ticket.priority)}</span></td>
          <td data-label={t("Department")}>{ticket.department?.name ?? <span className="muted">{t("None")}</span>}</td>
          {staff && <><td data-label={t("Contact")}>{ticket.contact ?? t("Unknown")}</td><td data-label={t("Assigned to")}>{ticket.assignees?.map(({ name }) => name).join(", ") || t("Unassigned")}</td></>}
          <td data-label={t("Updated")}>{formatDate(ticket.updated_at, t.locale)}</td>
        </tr>)}</tbody>
      </DataTable> : <div className="empty-state"><MessageSquare size={23} /><h2>{t("No tickets found")}</h2><p>{status || priority || department || tag || search ? t("Try different filters.") : t("Support requests will appear here.")}</p></div>}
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
