import { TagFilter } from "@/components/tags/tag-filter";
import { tagParam } from "@/lib/record-tags";
import Link from "next/link";
import { Plus } from "lucide-react";
import { DeliveryPagination, TaskTable } from "@/components/delivery/list";
import { Button, Panel, buttonClass } from "@/components/ui";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { pageNumber, taskStatuses, type DeliveryPage, type Task } from "@/lib/delivery";

export const generateMetadata = translatedTitle("Tasks");
export default async function TasksPage({ searchParams }: { searchParams: Promise<{ page?: string; status?: string; standalone?: string; tag?: string }> }) {
  const t = await getT();
  await requireUser("staff");
  const { page, status, standalone, tag } = await searchParams;
  const query: Record<string, string> = typeof status === "string" && Object.hasOwn(taskStatuses, status) ? { status } : {};
  if (standalone === "1") query.standalone = "1";
  if (tagParam(tag)) query.tag = tagParam(tag);
  const tasks = await crmApi<DeliveryPage<Task>>(`/tasks?${new URLSearchParams({ ...query, page: String(pageNumber(page)) })}`);
  return <><div className="page-heading"><div><h1>{t("Tasks")}</h1><p>{t("Track project tasks and your own to-dos. Add project tasks from a project.")}</p></div>
    <Link className={buttonClass({ variant: "primary" })} href="/admin/tasks/new"><Plus size={16} aria-hidden="true" /> {t("New to-do")}</Link></div>
    <Panel>
      <form action="/admin/tasks" className="filter-bar">
        <div className="field"><label htmlFor="task-status-filter" className="visually-hidden">{t("Status")}</label><select id="task-status-filter" name="status" defaultValue={query.status ?? ""}>
          <option value="">{t("All statuses")}</option>
          {Object.entries(taskStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
        </select></div>
        <TagFilter list="task" value={query.tag ?? ""} />
        <label className="checkbox-row"><input type="checkbox" name="standalone" value="1" defaultChecked={query.standalone === "1"} /> {t("Only tasks without a project")}</label>
        <Button type="submit">{t("Apply filter")}</Button>
      </form>
      <TaskTable tasks={tasks.data} /><DeliveryPagination result={tasks} href="/admin/tasks" query={query} />
    </Panel>
  </>;
}
