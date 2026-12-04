import { DeliveryPagination, TaskTable } from "@/components/delivery/list";
import { Button, Panel } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import { pageNumber, taskStatuses, type DeliveryPage, type Task } from "@/lib/delivery";

export const metadata = { title: "Tasks" };
export default async function TasksPage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string }> }) {
  await requireUser("staff");
  const { page, status } = await searchParams;
  const query: Record<string, string> = typeof status === "string" && Object.hasOwn(taskStatuses, status) ? { status } : {};
  const tasks = await crmApi<DeliveryPage<Task>>(`/tasks?${new URLSearchParams({ ...query, page: String(pageNumber(page)) })}`);
  return <><div className="page-heading"><div><h1>Tasks</h1><p>Track tasks across your assigned projects. Create new tasks from a project.</p></div></div>
    <Panel>
      <form action="/admin/tasks" className="filter-bar">
        <div className="field"><label htmlFor="task-status-filter" className="visually-hidden">Status</label><select id="task-status-filter" name="status" defaultValue={query.status ?? ""}>
          <option value="">All statuses</option>
          {Object.entries(taskStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></div>
        <Button type="submit">Apply filter</Button>
      </form>
      <TaskTable tasks={tasks.data} /><DeliveryPagination result={tasks} href="/admin/tasks" query={query} />
    </Panel>
  </>;
}
