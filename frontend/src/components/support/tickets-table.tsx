"use client";

import Link from "@/platform/link";
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ListChecks } from "lucide-react";
import { DeletePrompt } from "@/components/delete-dialog";
import { useT } from "@/components/i18n-provider";
import { ListTable, type ListColumn } from "@/components/list-table";
import { ManagedField } from "@/components/lists/managed-field";
import { Menu } from "@/components/menu";
import { PeoplePicker } from "@/components/people-picker";
import { FormDialog } from "@/components/projects/form-dialog";
import { Button } from "@/components/ui";
import { useMay } from "@/components/viewer-context";
import { formatDate, type StaffMember } from "@/lib/crm";
import type { ListMeta, ListPrefs } from "@/lib/list-view";
import { listChoices } from "@/lib/managed-lists";
import { ticketPriorities, ticketStatuses, type DepartmentOption, type SupportService, type TicketRow } from "@/lib/support";
import { changeTickets, deleteTickets, mergeTickets } from "@/lib/support-actions";
import { ticketParams, ticketQuery, type TicketFilters } from "@/lib/ticket-list";

type Props = { rows: TicketRow[]; departments: DepartmentOption[]; services: SupportService[]; staff: StaffMember[]; tags: string[]; meta: ListMeta; per: number; filters: TicketFilters; prefs: ListPrefs; manage: boolean; customers: boolean; search: ReactNode; empty: ReactNode };
type Asking = { what: "delete" | "change" | "merge"; rows: TicketRow[]; clear?: () => void };
const base = "/admin/support";
const dash = <span className="muted">—</span>;

/** The legacy columns, in the legacy order. */
export function TicketsTable({ rows, departments, services, staff, tags, meta, per, filters, prefs, manage, customers, search, empty }: Props) {
  const t = useT();
  const adds = useMay("admin");
  const [asking, setAsking] = useState<Asking | null>(null);
  const columns: ListColumn<TicketRow>[] = [
    { id: "tags", label: t("Tags"), cell: (row) => row.tags.length ? <span className="pill-row">{row.tags.map((tag) => <Link key={tag} className="pill" href={`${base}?${new URLSearchParams({ tag })}`}>{tag}</Link>)}</span> : dash },
    { id: "department", label: t("Department"), sort: "department", cell: (row) => row.department?.name ?? dash },
    { id: "service", label: t("Service"), sort: "service", cell: (row) => row.service?.name ?? dash },
    { id: "contact", label: t("Contact"), sort: "contact", cell: (row) => <>{row.contact ?? t("Unknown")}{row.customer && row.customer.name !== row.contact && <small className="muted payment-title">{customers ? <Link href={`/admin/customers/${row.customer.id}`}>{row.customer.name}</Link> : row.customer.name}</small>}{row.guest && row.contact_email && <small className="muted payment-title">{row.contact_email}</small>}</> },
    { id: "status", label: t("Status"), sort: "status", cell: (row) => <span className={`pill pill-${row.status}`}>{t(ticketStatuses[row.status])}</span> },
    { id: "priority", label: t("Priority"), sort: "priority", cell: (row) => <span className={`pill priority-${row.priority}`}>{t(ticketPriorities[row.priority] ?? row.priority)}</span> },
    { id: "last_reply", label: t("Last reply"), sort: "last_reply", cell: (row) => row.last_reply_at ? formatDate(row.last_reply_at, t.locale) : <span className="muted">{t("No reply yet")}</span> },
    { id: "created", label: t("Created"), sort: "created_at", cell: (row) => formatDate(row.created_at, t.locale) },
    { id: "assigned", label: t("Assigned to"), extra: true, cell: (row) => row.assignees.map(({ name }) => name).join(", ") || <span className="muted">{t("Unassigned")}</span> },
    { id: "project", label: t("Project"), extra: true, cell: (row) => row.project ? <Link href={`/admin/projects/${row.project.id}`}>{row.project.name}</Link> : dash },
    { id: "updated", label: t("Updated"), extra: true, cell: (row) => formatDate(row.updated_at, t.locale) },
  ];
  const params = ticketParams(filters).toString(), same = <option value="">{t("Leave as it is")}</option>;
  const ids = asking?.rows.map(({ id }) => id) ?? [], close = () => setAsking(null);
  const statuses = Object.entries(ticketStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>);
  return <>
    <ListTable list="ticket" label={t("Support tickets")} base={base} params={params} sort={filters.sort} dir={filters.dir} prefs={prefs} per={per} meta={meta} rows={rows} columns={columns}
      lead={{ label: "#", sort: "number", cell: (row) => row.id }}
      name={{ label: t("Subject"), sort: "subject", cell: (row) => <><Link href={`${base}/${row.id}`}>{row.subject}<span className="visually-hidden"> #{row.id}</span></Link>{row.merged && <span className="pill-row expense-marks"><span className="pill">{t("Merged")}</span></span>}
        <span className="row-links no-print"><Link href={`${base}/${row.id}`}>{t("View")}<span className="visually-hidden"> {row.subject}</span></Link><Link href={`${base}/${row.id}?tab=settings`}>{t("Edit")}<span className="visually-hidden"> {row.subject}</span></Link>
          {manage && <button type="button" className="danger-text" onClick={() => setAsking({ what: "delete", rows: [row] })}>{t("Delete")}<span className="visually-hidden"> {row.subject}</span></button>}</span></> }}
      rowTitle={(row) => row.subject}
      bulk={(chosen, clear) => <><Button type="button" size="compact" onClick={() => setAsking({ what: "change", rows: chosen, clear })}><ListChecks size={15} aria-hidden="true" />{t("Change selected")}</Button>
        <Menu label={t("More")} size="compact" align="start">{chosen.length > 1 && <button type="button" className="menu-item" onClick={() => setAsking({ what: "merge", rows: chosen, clear })}>{t("Merge selected")}</button>}
          <a className="menu-item" href={`/ticket-export?${ticketQuery(filters)}&ids=${chosen.map(({ id }) => id).join(",")}`} download>{t("Export selected (CSV)")}</a>
          {manage && <button type="button" className="menu-item danger-text" onClick={() => setAsking({ what: "delete", rows: chosen, clear })}>{t("Delete selected")}</button>}</Menu></>}
      exportHref={`/ticket-export?${ticketQuery(filters)}`} search={search} empty={empty} />
    {asking?.what === "delete" && createPortal(<DeletePrompt title={asking.rows.length === 1 ? t("Delete {name}?", { name: asking.rows[0].subject }) : t("Move the {count} selected to Trash?", { count: asking.rows.length })}
      description={t("The ticket and its conversation will move to Trash and can be restored by an administrator.")}
      action={async (state, data) => { const result = await deleteTickets(ids, state, data); if (result.saved) asking.clear?.(); return result; }} onClose={close} />, document.body)}
    {asking?.what === "change" && createPortal(<FormDialog title={ids.length === 1 ? t("Change 1 ticket") : t("Change {count} tickets", { count: ids.length })} submit={t("Save changes")} onClose={close}
      action={async (state, data) => { const result = await changeTickets(ids, state, data); if (result.saved) asking.clear?.(); return result; }}>
      <div className="form-grid">
        <label className="field">{t("Status")}<select name="status">{same}{statuses}</select></label>
        <label className="field">{t("Priority")}<select name="priority">{same}{Object.entries(ticketPriorities).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label>
        {manage && (departments.length > 0 || adds) && <ManagedField list="departments" label={t("Department")} name="support_department_id" first={same} options={listChoices(departments)} />}
        {(services.length > 0 || adds) && <ManagedField list="services" label={t("Service")} name="support_service_id" first={same} options={listChoices(services)} />}
        <label className="field">{t("Add tags (comma separated)")}<input name="tags" maxLength={400} list="ticket-tags" autoComplete="off" /><datalist id="ticket-tags">{tags.map((tag) => <option key={tag} value={tag} />)}</datalist></label>
      </div>
      {manage && staff.length > 0 && <PeoplePicker name="assignee_ids" legend={t("Assign to")} options={staff} hint={t("They take the place of whoever is on these tickets now. Choose nobody to leave that as it is.")} />}
    </FormDialog>, document.body)}
    {asking?.what === "merge" && createPortal(<FormDialog title={t("Merge {count} tickets", { count: ids.length })} submit={t("Merge tickets")} onClose={close}
      action={async (state, data) => { const result = await mergeTickets(ids, state, data); if (result.saved) asking.clear?.(); return result; }}>
      <p className="muted">{t("All messages, files, notes, reminders and tasks move to the main ticket. The others close and point to it. This can't be undone.")}</p>
      <label className="field">{t("Main ticket")}<select name="into" required defaultValue={Math.min(...ids)}>{[...asking.rows].sort((a, b) => a.id - b.id).map((row) => <option key={row.id} value={row.id}>#{row.id} {row.subject}</option>)}</select></label>
      <label className="field">{t("Its status")}<select name="status">{same}{statuses}</select></label>
    </FormDialog>, document.body)}
  </>;
}
