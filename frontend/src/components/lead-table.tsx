import Link from "next/link";
import { UsersRound } from "lucide-react";
import { formatDate, initials, type Lead } from "@/lib/crm";
import { sourceName, statusName, statusPill, type LeadCatalog } from "@/lib/leads";
import { DataTable, buttonClass } from "./ui";
import { DeleteDialog } from "./delete-dialog";
import { trashLead } from "@/lib/trash-actions";
import { LeadStatusForm } from "./lead-status-form";

export function LeadTable({ leads, catalog, editable = false, canDelete = false, canConvert = false }: { leads: Lead[]; catalog: LeadCatalog; editable?: boolean; canDelete?: boolean; canConvert?: boolean }) {
  const actions = canDelete || canConvert;
  if (leads.length === 0) return <div className="empty-state"><UsersRound size={26} /><h3>No leads to show</h3>
    <p>{editable ? "Adjust your filters or create a lead." : "New leads will appear here."}</p>
  </div>;
  return <DataTable label="Leads table">
      <thead><tr><th scope="col">Lead</th><th scope="col">Status</th><th scope="col">Assigned to</th><th scope="col">Source</th><th scope="col">Created</th>{actions && <th scope="col">Actions</th>}</tr></thead>
      <tbody>{leads.map((lead) => <tr key={lead.id}>
        <th scope="row"><div className="lead-identity">
          <span className={`avatar lead-avatar tone-${lead.id % 5}`} aria-hidden="true">{initials(lead.name)}</span>
          <span><Link className="lead-link" href={`/admin/leads/${lead.id}`}><strong>{lead.name}</strong></Link>{(lead.email || lead.phone) && <small>{lead.email || lead.phone}</small>}
            <small className="lead-meta-phone">{lead.assignees.map((member) => member.name).join(", ") || "Unassigned"} · {sourceName(catalog, lead.source)}</small></span>
        </div></th>
        <td>{editable ? <LeadStatusForm key={lead.status} lead={lead} catalog={catalog} /> : <span className={statusPill(catalog, lead.status)}>{statusName(catalog, lead.status)}</span>}</td>
        <td><span className="assignees">{lead.assignees.map((member) => member.name).join(", ") || "Unassigned"}</span></td>
        <td>{sourceName(catalog, lead.source)}{lead.company && <small className="lead-company">{lead.company}</small>}</td>
        <td className="date-cell">{formatDate(lead.created_at)}</td>
        {actions && <td><div className="table-actions">{canConvert && <Link className={buttonClass({ size: "compact" })} href={`/admin/customers/convert/${lead.id}`}>Convert</Link>}{canDelete && <DeleteDialog label="Delete" title={`Delete ${lead.name}?`} description="This lead will move to Trash. An administrator can restore it with its assignments and status." action={trashLead.bind(null, lead.id)} quiet />}</div></td>}
      </tr>)}</tbody>
  </DataTable>;
}
