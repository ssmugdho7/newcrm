import { TagFilter } from "@/components/tags/tag-filter";
import { tagParam } from "@/lib/record-tags";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { DeliveryPagination, TaskTable } from "@/components/delivery/list";
import { Button, Panel, buttonClass } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import { pageNumber, taskStatuses, type DeliveryPage, type Task } from "@/lib/delivery";

export const metadata = { title: "Tasks" };
export default async function TasksPage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string; standalone?: string; tag?: string; q?: string; mine?: string; due?: string }> }) {
  await requireUser("staff");
  const { page, status, standalone, tag, q, mine, due } = await searchParams;
  const query: Record<string, string> = typeof status === "string" && Object.hasOwn(taskStatuses, status) ? { status } : {};
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  if (search) query.q = search;
  if (due === "overdue" || due === "week") query.due = due;
  if (mine === "1") query.mine = "1";
  if (standalone === "1") query.standalone = "1";
  if (tagParam(tag)) query.tag = tagParam(tag);
  const tasks = await crmApi<DeliveryPage<Task>>(`/tasks?${new URLSearchParams({ ...query, page: String(pageNumber(page)) })}`);
  return <><div className="page-heading"><div><h1>Tasks</h1><p>Track project tasks and your own to-dos. Add project tasks from a project.</p></div>
    <Link className={buttonClass({ variant: "primary" })} href="/admin/tasks/new"><Plus size={16} aria-hidden="true" /> New to-do</Link></div>
    <Panel>
      <form action="/admin/tasks" className="filter-bar">
        <label className="search-field"><Search size={18} aria-hidden="true" /><span className="visually-hidden">Search tasks</span><input name="q" maxLength={100} defaultValue={search} placeholder="Search task or project…" /></label>
        <div className="field"><label htmlFor="task-status-filter" className="visually-hidden">Status</label><select id="task-status-filter" name="status" defaultValue={query.status ?? ""}>
          <option value="">All statuses</option>
          {Object.entries(taskStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></div>
        <div className="field"><label htmlFor="task-due-filter" className="visually-hidden">Due date</label><select id="task-due-filter" name="due" defaultValue={query.due ?? ""}>
          <option value="">Any due date</option>
          <option value="overdue">Overdue</option>
          <option value="week">Due in the next 7 days</option>
        </select></div>
        <TagFilter list="task" value={query.tag ?? ""} />
        <label className="checkbox-row"><input type="checkbox" name="mine" value="1" defaultChecked={query.mine === "1"} /> Only my tasks</label>
        <label className="checkbox-row"><input type="checkbox" name="standalone" value="1" defaultChecked={query.standalone === "1"} /> Only tasks without a project</label>
        <Button type="submit">Apply filter</Button>
        {Object.keys(query).length > 0 && <Link href="/admin/tasks" className={buttonClass({ variant: "ghost" })}>Clear</Link>}
      </form>
      <TaskTable tasks={tasks.data} empty={Object.keys(query).length > 0 ? "No tasks match. Try other filters." : undefined} /><DeliveryPagination result={tasks} href="/admin/tasks" query={query} />
    </Panel>
  </>;
}
