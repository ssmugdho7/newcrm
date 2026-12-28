import Link from "@/platform/link";
import { UsersRound } from "lucide-react";
import { formatDate, initials, type Lead } from "@/lib/crm";
import { sourceName, statusName, statusPill, type LeadCatalog } from "@/lib/leads";
import { DataTable } from "./ui";
import { useT } from "#use-t";

/** The newest leads on the dashboard. */
export function LeadTable({ leads, catalog }: { leads: Lead[]; catalog: LeadCatalog }) {
  const t = useT();
  if (leads.length === 0) return <div className="empty-state"><UsersRound size={26} /><h3>{t("No leads to show")}</h3><p>{t("New leads will appear here.")}</p></div>;
  return <DataTable label={t("Leads table")}>
      <thead><tr><th scope="col">{t("Lead")}</th><th scope="col">{t("Status")}</th><th scope="col">{t("Assigned to")}</th><th scope="col">{t("Source")}</th><th scope="col">{t("Created")}</th></tr></thead>
      <tbody>{leads.map((lead) => <tr key={lead.id}>
        <th scope="row"><div className="lead-identity">
          <span className={`avatar lead-avatar tone-${lead.id % 5}`} aria-hidden="true">{initials(lead.name)}</span>
          <span><Link className="lead-link" href={`/admin/leads/${lead.id}`}><strong>{lead.name}</strong></Link>{(lead.email || lead.phone) && <small>{lead.email || lead.phone}</small>}
            <small className="lead-meta-phone">{lead.assignees.map((member) => member.name).join(", ") || t("Unassigned")} · {sourceName(catalog, lead.source)}</small></span>
        </div></th>
        <td><span className={statusPill(catalog, lead.status)}>{statusName(catalog, lead.status)}</span></td>
        <td><span className="assignees">{lead.assignees.map((member) => member.name).join(", ") || t("Unassigned")}</span></td>
        <td>{sourceName(catalog, lead.source)}{lead.company && <small className="lead-company">{lead.company}</small>}</td>
        <td className="date-cell">{formatDate(lead.created_at, t.locale)}</td>
      </tr>)}</tbody>
  </DataTable>;
}
