import { DeleteDialog } from "@/components/delete-dialog";
import { DataTable, Panel } from "@/components/ui";
import type { DeliveryPage } from "@/lib/delivery";
import { deleteMilestone } from "@/lib/milestone-actions";
import { milestoneStatuses, type Milestone, type PublicMilestone } from "@/lib/milestones";
import { DeliveryPagination, DeliveryPanel } from "./list";
import { MilestoneForm } from "./milestone-form";

export function ProjectMilestones({ result, project, canManage, href, query }: {
  result: DeliveryPage<PublicMilestone>; project: number; canManage: boolean; href: string; query?: Record<string, string>;
}) {
  return <>
    <Panel>
      <div className="panel-heading"><h2>Milestones</h2></div>
      {result.data.length ? <DataTable label="Milestones">
        <thead><tr><th scope="col">Milestone</th><th scope="col">Target date</th><th scope="col">Status</th>{canManage && <th scope="col">Actions</th>}</tr></thead>
        <tbody>{result.data.map((item) => <tr key={item.id}>
          <th scope="row">{item.name}</th><td>{item.due_on ?? "—"}</td><td>{milestoneStatuses[item.status]}</td>
          {canManage && <td>
            <details><summary>Edit milestone</summary><MilestoneForm project={project} milestone={item as Milestone} /></details>
            <DeleteDialog label="Delete milestone" title="Move this milestone to Trash?"
              description="The milestone will disappear from the project until an administrator restores it."
              action={deleteMilestone.bind(null, project, item.id)} quiet />
          </td>}
        </tr>)}</tbody>
      </DataTable> : <p className="empty-state">No milestones yet.</p>}
      <DeliveryPagination result={result} href={href} query={query} pageField="milestone_page" />
    </Panel>
    {canManage && <DeliveryPanel><h2>Add milestone</h2><MilestoneForm project={project} /></DeliveryPanel>}
  </>;
}
