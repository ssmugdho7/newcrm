import Link from "next/link";
import { UsersRound } from "lucide-react";
import { formatDate, initials, type Lead } from "@/lib/crm";
import { sourceName, statusName, statusPill, type LeadCatalog } from "@/lib/leads";
import { DataTable, buttonClass } from "./ui";
import { DeleteDialog } from "./delete-dialog";
import { trashLead } from "@/lib/trash-actions";
import { LeadStatusForm } from "./lead-status-form";
import { useT } from "#use-t";

export function LeadTable({ leads, catalog, editable = false, canDelete = false, canConvert = false }: { leads: Lead[]; catalog: LeadCatalog; editable?: boolean; canDelete?: boolean; canConvert?: boolean }) {
  const t = useT();
  const actions = canDelete || canConvert;
  if (leads.length === 0) return <div className="empty-state"><UsersRound size={26} /><h3>{t("No leads to show")}</h3>
    <p>{editable ? t("Adjust your filters or create a lead.") : t("New leads will appear here.")}</p>
  </div>;
  return <DataTable label={t("Leads table")}>
      <thead><tr><th scope="col">{t("Lead")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Assigned to")}</th><th scope="col">{t("Source")}</th><th scope="col">{t("Created")}</th>{actions && <th scope="col">{t("Actions")}</th>}</tr></thead>
      <tbody>{leads.map((lead) => <tr key={lead.id}>
        <th scope="row"><div className="lead-identity">
          <span className={`avatar lead-avatar tone-${lead.id % 5}`} aria-hidden="true">{initials(lead.name)}</span>
          <span><Link className="lead-link" href={`/admin/leads/${lead.id}`}><strong>{lead.name}</strong></Link>{(lead.email || lead.phone) && <small>{lead.email || lead.phone}</small>}
            <small className="lead-meta-phone">{lead.assignees.map((member) => member.name).join(", ") || t("Unassigned")} · {t(sourceName(catalog, lead.source))}</small></span>
        </div></th>
        <td>{editable ? <LeadStatusForm key={lead.status} lead={lead} catalog={catalog} /> : <span className={statusPill(catalog, lead.status)}>{t(statusName(catalog, lead.status))}</span>}</td>
        <td><span className="assignees">{lead.assignees.map((member) => member.name).join(", ") || t("Unassigned")}</span></td>
        <td>{t(sourceName(catalog, lead.source))}{lead.company && <small className="lead-company">{lead.company}</small>}</td>
        <td className="date-cell">{formatDate(lead.created_at, t.locale)}</td>
        {actions && <td><div className="table-actions">{canConvert && <Link className={buttonClass({ size: "compact" })} href={`/admin/customers/convert/${lead.id}`}>{t("Convert")}</Link>}{canDelete && <DeleteDialog label={t("Delete")} title={t("Delete {name}?", { name: lead.name })} description={t("This lead will move to Trash. An administrator can restore it with its assignments and status.")} action={trashLead.bind(null, lead.id)} quiet />}</div></td>}
      </tr>)}</tbody>
  </DataTable>;
}
