import { DeleteDialog } from "@/components/delete-dialog";
import { DataTable, Panel } from "@/components/ui";
import type { DeliveryPage } from "@/lib/delivery";
import { deleteMilestone } from "@/lib/milestone-actions";
import { milestoneStatuses, type Milestone, type PublicMilestone } from "@/lib/milestones";
import { DeliveryPagination, DeliveryPanel } from "./list";
import { formatDay } from "@/lib/sales";
import { MilestoneForm } from "./milestone-form";
import { useT } from "#use-t";

export function ProjectMilestones({ result, project, canManage, href, query }: {
  result: DeliveryPage<PublicMilestone>; project: number; canManage: boolean; href: string; query?: Record<string, string>;
}) {
  const t = useT();
  return <>
    <Panel>
      <div className="panel-heading"><h2>{t("Milestones")}</h2></div>
      {result.data.length ? <DataTable label={t("Milestones")}>
        <thead><tr><th scope="col">{t("Milestone")}</th><th scope="col">{t("Target date")}</th><th scope="col">{t("Status")}</th>{canManage && <th scope="col">{t("Actions")}</th>}</tr></thead>
        <tbody>{result.data.map((item) => <tr key={item.id}>
          <th scope="row">{item.name}{canManage && item.description && <small className="muted cell-note">{item.description}</small>}</th><td>{item.due_on ? `${item.starts_on ? `${formatDay(item.starts_on.slice(0, 10), undefined, t.locale)} – ` : ""}${formatDay(item.due_on.slice(0, 10), undefined, t.locale)}` : "—"}</td><td>{t(milestoneStatuses[item.status])}</td>
          {canManage && <td>
            <details><summary>{t("Edit milestone")}</summary><MilestoneForm project={project} milestone={item as Milestone} /></details>
            <DeleteDialog label={t("Delete milestone")} title={t("Move this milestone to Trash?")}
              description={t("The milestone will disappear from the project until an administrator restores it.")}
              action={deleteMilestone.bind(null, project, item.id)} quiet />
          </td>}
        </tr>)}</tbody>
      </DataTable> : <p className="empty-state">{t("No milestones yet.")}</p>}
      <DeliveryPagination result={result} href={href} query={query} pageField="milestone_page" />
    </Panel>
    {canManage && <DeliveryPanel><h2>{t("Add milestone")}</h2><MilestoneForm project={project} /></DeliveryPanel>}
  </>;
}
