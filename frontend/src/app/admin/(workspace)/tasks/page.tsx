import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { CalendarRange, ClipboardList, Columns3, List, Plus, Search } from "lucide-react";
import { FilterPanel } from "@/components/filter-panel";
import { StatusBoard } from "@/components/status-board";
import { TagFilter } from "@/components/tags/tag-filter";
import { taskCard } from "@/components/tasks/task-card";
import { TasksTable } from "@/components/tasks/tasks-table";
import { Button, Panel, buttonClass } from "@/components/ui";
import { crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, type StaffMember } from "@/lib/crm";
import { taskPriorities, taskStatuses, type DeliveryPage, type Task } from "@/lib/delivery";
import { prefsCookie, readPage, readPer, readPrefs } from "@/lib/list-view";
import { todayInNewYork } from "@/lib/sales";
import { moveTask } from "@/lib/task-actions";
import { readTaskFilters, taskAbout, taskFiltersOn, taskParams, taskQuery, taskSorts, taskStates, type TaskFilters, type TaskState, type TaskSummary } from "@/lib/task-list";
import type { TimeEntry } from "@/lib/work";

export const generateMetadata = translatedTitle("Tasks");
const base = "/admin/tasks";
const boardCards = 25;

/** Tasks, laid out like the legacy page: how many are in each status and how many of those are yours, then the full table or the board. */
export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const [viewer, params] = await Promise.all([requireUser("staff"), searchParams]);
  const board = params.view === "board";
  const prefs = readPrefs((await cookies()).get(prefsCookie("task"))?.value, taskSorts);
  const asked = readTaskFilters(params);
  // Newest first until this person sorts otherwise.
  const filters: TaskFilters = asked.sort ? asked : { ...asked, sort: prefs.sort ?? "number", dir: prefs.sort ? prefs.dir : "desc" };
  const per = readPer(params, prefs);
  const list = taskQuery(filters);
  Object.entries({ page: String(readPage(params)), per_page: String(per) }).forEach(([name, value]) => list.set(name, value));
  const filtersOnBoard: TaskFilters = { ...asked, status: "" };
  early("/record-tags?record_type=task");
  const [summary, staff, timer, records, columns] = await Promise.all([
    crmApi<{ data: TaskSummary }>("/tasks/summary").then((result) => result.data),
    crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []),
    crmApi<{ data: TimeEntry | null }>("/timer").then((result) => result.data).catch(() => null),
    board ? null : crmApi<DeliveryPage<Task>>(`/tasks?${list}`),
    // One request per status keeps the board on the same visibility rules as the list.
    board ? Promise.all((Object.keys(taskStatuses) as (keyof typeof taskStatuses)[]).map(async (key) => {
      const query = taskQuery({ ...filtersOnBoard, status: key });
      query.set("per_page", String(boardCards));
      const { data, total } = await crmApi<DeliveryPage<Task>>(`/tasks?${query}`);
      return { key, tasks: data, total };
    })) : null,
  ]);
  const at = (next: Partial<TaskFilters>, keep = true) => { const query = taskParams(next); if (board && keep) query.set("view", "board"); return query.size ? `${base}?${query}` : base; };
  const active = taskFiltersOn(asked), filtered = active > 0 || Boolean(asked.q || asked.state || asked.status || asked.customer || asked.lead || asked.project_id);
  const shortcuts = (["mine", "today", "overdue", "week", "following", "unassigned", "upcoming", "recurring", "billable", "billed"] as TaskState[]).filter((state) => summary.states[state] > 0 || asked.state === state);
  const manage = can(viewer, "projects.manage"), today = todayInNewYork();
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Tasks")}</h1></div></div>
    <nav className="contract-counters task-counters" aria-label={t("Tasks by status")}>
      {summary.statuses.map(({ key, count, mine }) => <Link key={key} href={at(asked.status === key ? { ...asked, status: "" } : { ...asked, status: key, state: asked.state === "mine" ? "mine" : "" }, false)} aria-current={asked.status === key ? "page" : undefined}>
        <strong>{count}</strong><span className={`ink-${{ not_started: "gray", in_progress: "violet", review: "gold", testing: "blue", completed: "green" }[key]}`}>{t(taskStatuses[key])}</span><small className="muted">{t("Tasks assigned to me: {count}", { count: mine })}</small></Link>)}
    </nav>
    <div className="contract-tools no-print">
      <span className="heading-actions">
        <Link className={buttonClass({ variant: "primary" })} href={`${base}/new`}><Plus size={16} aria-hidden="true" />{t("New task")}</Link>
        {board ? <Link href={at(asked, false)} className={buttonClass()}><List size={16} aria-hidden="true" />{t("Show as a list")}</Link>
          : <Link href={`${base}?${new URLSearchParams([...taskParams(filtersOnBoard), ["view", "board"]])}`} className={buttonClass()}><Columns3 size={16} aria-hidden="true" />{t("Show as a board")}</Link>}
        <Link href={`${base}/overview`} className={buttonClass()}><CalendarRange size={16} aria-hidden="true" />{t("Tasks overview")}</Link>
      </span>
      <FilterPanel list="task" base={base} count={active}>
        <form action={base} className="contract-filters">
          {(["q", "state", "status", "sort", "dir", "customer", "lead", "project_id"] as const).map((name) => asked[name] && <input key={name} type="hidden" name={name} value={asked[name]} />)}
          {board && <input type="hidden" name="view" value="board" />}
          <div className="form-grid">
            <label className="field">{t("Assigned to")}<select name="member" defaultValue={asked.member}><option value="">{t("Anyone")}</option><option value={viewer.id}>{t("Me")}</option>{staff.filter(({ id }) => id !== viewer.id).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <label className="field">{t("Priority")}<select name="priority" defaultValue={asked.priority}><option value="">{t("Any")}</option>{Object.entries(taskPriorities).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
            <label className="field">{t("Related to")}<select name="about" defaultValue={asked.about}><option value="">{t("Any")}</option>{Object.entries(taskAbout).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
            <TagFilter list="task" value={asked.tag} />
            <span className="field-pair"><label className="field">{t("Starts from")}<input type="date" name="start_from" defaultValue={asked.start_from} /></label><label className="field">{t("to")}<input type="date" name="start_to" defaultValue={asked.start_to} /></label></span>
            <span className="field-pair"><label className="field">{t("Due from")}<input type="date" name="due_from" defaultValue={asked.due_from} /></label><label className="field">{t("to")}<input type="date" name="due_to" defaultValue={asked.due_to} /></label></span>
            <label className="checkbox-row"><input type="checkbox" name="standalone" value="1" defaultChecked={asked.standalone === "1"} /> {t("Only tasks without a project")}</label>
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={at({ q: asked.q, state: asked.state, status: asked.status })} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <nav className="status-chips no-print" aria-label={t("Show")}>
      <Link href={at({ ...asked, status: "", state: "" })} aria-current={!asked.status && !asked.state ? "page" : undefined}><strong>{summary.states.open}</strong>{t(taskStates.open)}</Link>
      {shortcuts.map((state) => <Link key={state} href={at({ ...asked, state, status: "" })} aria-current={asked.state === state ? "page" : undefined}><strong>{summary.states[state]}</strong>{t(taskStates[state])}</Link>)}
    </nav>
    {columns && <>
      <form action={base} className="board-search search-inline" role="search">
        <input type="hidden" name="view" value="board" />{[...taskParams({ ...filtersOnBoard, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search tasks")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search task or project…")} /></label>
        <Button size="compact">{t("Apply")}</Button>
      </form>
      <StatusBoard key={columns.map(({ tasks }) => tasks.map((task) => `${task.id}:${task.status}`).join()).join("|")} label={t("Tasks by status")} dropText={t("Drop a task here")} move={moveTask}
        columns={columns.map(({ key, tasks, total }) => ({ key, name: t(taskStatuses[key]), pill: `pill pill-${key}`, total, cards: tasks.map((task) => taskCard(task, today, t)), moreHref: `${base}?${taskParams({ ...filtersOnBoard, status: key })}` }))} />
    </>}
    {records && <Panel className="contract-list">
      <TasksTable rows={records.data} staff={staff} meta={records} per={per} filters={filters} prefs={prefs} today={today} manage={manage} timer={timer?.task?.id ?? null}
        search={<form action={base} className="search-inline" role="search">
          {[...taskParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search tasks")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search task or project…")} /></label>
        </form>}
        empty={<div className="empty-state"><ClipboardList size={28} aria-hidden="true" /><h3>{filtered ? t("Nothing matches") : t("No tasks yet.")}</h3>
          <p>{filtered ? <Link href={base}>{t("Show all of them")}</Link> : t("Add the first one with the New task button.")}</p></div>} />
    </Panel>}
  </div>;
}
