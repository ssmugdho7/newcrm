"use client";

import Link from "@/platform/link";
import { useState } from "react";
import { createPortal } from "react-dom";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { InstantSelect } from "@/components/instant-select";
import { Menu } from "@/components/menu";
import { FormDialog } from "@/components/projects/form-dialog";
import { Button, DataTable, Panel } from "@/components/ui";
import { formatDate } from "@/lib/crm";
import { ticketPriorities, ticketStatuses, type OtherTicket, type StaffTicket } from "@/lib/support";
import { mergeTickets, setTicketPriority, setTicketStatus, trashTicket } from "@/lib/support-actions";

const choices = (list: Record<string, string>, t: (text: string) => string) => Object.entries(list).map(([value, label]) => ({ value, label: t(label) }));

/** The status and the priority under the title. They save as soon as another one is chosen. */
export function TicketSelects({ ticket }: { ticket: StaffTicket }) {
  const t = useT();
  if (!ticket.can_manage || ticket.merged) return <><span className={`pill pill-${ticket.status}`}>{t(ticketStatuses[ticket.status])}</span><span className={`pill priority-${ticket.priority}`}>{t(ticketPriorities[ticket.priority])}</span></>;
  return <><InstantSelect label={t("Status")} name="status" value={ticket.status} options={choices(ticketStatuses, t)} pill={(status) => `pill pill-${status}`} save={setTicketStatus.bind(null, ticket.id)} />
    <InstantSelect label={t("Priority")} name="priority" value={ticket.priority} options={choices(ticketPriorities, t)} pill={(priority) => `pill priority-${priority}`} save={setTicketPriority.bind(null, ticket.id)} /></>;
}

export function TicketMenu({ id, manage }: { id: number; manage: boolean }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  return <><Menu label={t("More")}>
    <Link className="menu-item" href={`/admin/tasks/new?ticket=${id}`}>{t("New task")}</Link>
    <button type="button" className="menu-item" onClick={() => window.setTimeout(() => window.print(), 50)}>{t("Print or save as PDF")}</button>
    {manage && <button type="button" className="menu-item danger-text" onClick={() => setAsking(true)}>{t("Delete ticket")}</button>}
  </Menu>
    {asking && createPortal(<DeletePrompt title={t("Delete this ticket?")} description={t("The ticket and its conversation will move to Trash and can be restored by an administrator.")} action={trashTicket.bind(null, id)} onClose={() => setAsking(false)} />, document.body)}</>;
}

/** What the same person asked before, with a button to bring it all together. */
export function OtherTickets({ ticket }: { ticket: StaffTicket }) {
  const t = useT();
  const [merging, setMerging] = useState<OtherTicket | null>(null);
  if (!ticket.other_tickets.length) return <Panel className="work-panel"><p className="work-empty">{t("No other tickets from this person.")}</p></Panel>;
  return <Panel><DataTable label={t("Other tickets")} className="rows-on-phone"><thead><tr><th scope="col">{t("Ticket")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Updated")}</th><th scope="col"><span className="visually-hidden">{t("Actions")}</span></th></tr></thead>
    <tbody>{ticket.other_tickets.map((other) => <tr key={other.id}><th scope="row"><Link href={`/admin/support/${other.id}`}>#{other.id} {other.subject}</Link></th><td><span className={`pill pill-${other.status}`}>{t(ticketStatuses[other.status])}</span></td><td data-label={t("Updated")}>{formatDate(other.updated_at, t.locale)}</td>
      <td>{other.merged_here ? <span className="muted">{t("Merged into this one")}</span> : other.merged ? <span className="muted">{t("Merged")}</span> : ticket.can_manage && !ticket.merged && <Button type="button" size="compact" onClick={() => setMerging(other)}>{t("Merge into this one")}<span className="visually-hidden">: {other.subject}</span></Button>}</td></tr>)}</tbody></DataTable>
    {merging && createPortal(<FormDialog title={t("Merge ticket #{id} into this one?", { id: merging.id })} submit={t("Merge tickets")} action={mergeTickets.bind(null, [ticket.id, merging.id])} onClose={() => setMerging(null)}>
      <input type="hidden" name="into" value={ticket.id} />
      <p>{t("Everything in “{name}” moves here: its messages, files, notes, reminders and tasks. That ticket closes and points to this one. This can't be undone.", { name: merging.subject })}</p>
    </FormDialog>, document.body)}</Panel>;
}
