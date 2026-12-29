import Link from "@/platform/link";
import { cookies } from "@/platform/cookies";
import { ChartNoAxesGantt, FolderOpen, List, Plus, Search, Tags } from "lucide-react";
import { FilterPanel } from "@/components/filter-panel";
import { Gantt } from "@/components/projects/gantt";
import { ProjectsTable } from "@/components/projects/projects-table";
import { TagFilter } from "@/components/tags/tag-filter";
import { Button, buttonClass, Panel } from "@/components/ui";
import { crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import { can, type StaffMember } from "@/lib/crm";
import { prefsCookie, readPage, readPer, readPrefs } from "@/lib/list-view";
import { billingTypes, projectFiltersOn, projectParams, projectPhases, projectQuery, projectSorts, projectStates, readProjectFilters, type ProjectFields, type ProjectFilters, type ProjectRow, type ProjectState, type ProjectSummary, type ProjectTimeline } from "@/lib/project-list";
import { todayInNewYork, usd } from "@/lib/sales";
import type { DeliveryPage } from "@/lib/delivery";

export const generateMetadata = translatedTitle("Projects");
const base = "/admin/projects";

/** Projects, laid out like the legacy page: counters, the statuses in use, then the full table or a timeline of them all. */
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const viewer = await requireUser("staff");
  const manage = can(viewer, "projects.manage"), money = manage || can(viewer, "sales.view");
  const params = await searchParams;
  const timeline = params.view === "timeline";
  const prefs = readPrefs((await cookies()).get(prefsCookie("project"))?.value, projectSorts);
  const asked = readProjectFilters(params, money);
  // Newest first until this person sorts otherwise.
  const usual = prefs.sort && (money || prefs.sort !== "cost") ? prefs.sort : "number";
  const filters: ProjectFilters = asked.sort ? asked : { ...asked, sort: usual, dir: usual === prefs.sort ? prefs.dir : "desc" };
  const per = readPer(params, prefs);
  const list = projectQuery(filters);
  Object.entries({ page: String(readPage(params)), per_page: String(per) }).forEach(([name, value]) => list.set(name, value));
  early("/record-tags?record_type=project");
  const [summary, records, chart, staff] = await Promise.all([
    crmApi<{ data: ProjectSummary }>("/projects/summary").then((result) => result.data),
    timeline ? null : crmApi<DeliveryPage<ProjectRow> & { fields: ProjectFields; per_page: number }>(`/projects?${list}`),
    timeline ? crmApi<{ data: ProjectTimeline[]; meta: { total: number } }>(`/projects/timelines?${projectParams({ ...asked, sort: undefined, dir: undefined })}`) : null,
    manage ? crmApi<{ data: StaffMember[] }>("/staff").then((result) => result.data).catch(() => []) : [],
  ]);
  const at = (next: Partial<ProjectFilters>, keep = true) => { const query = projectParams(next); if (timeline && keep) query.set("view", "timeline"); return query.size ? `${base}?${query}` : base; };
  const active = projectFiltersOn(asked), filtered = active > 0 || Boolean(asked.q || asked.state || asked.status);
  const counter = (href: string, on: boolean, value: string | number, label: string, tone: string) => <Link href={on ? at({}) : href} aria-current={on ? "page" : undefined}><strong>{value}</strong><span className={`ink-${tone}`}>{label}</span></Link>;
  const chips = [
    ...summary.statuses.filter(({ id, count }) => count > 0 || asked.status === String(id)).map((status) => ({ key: String(status.id), label: t(status.name), color: status.color, count: status.count })),
    ...(Object.keys(summary.unset) as (keyof typeof projectPhases)[]).map((phase) => ({ key: phase, label: t(projectPhases[phase]), color: "var(--muted)", count: summary.unset[phase] ?? 0 })),
  ];
  const mine = (["mine", "pinned", "finished"] as ProjectState[]).filter((state) => summary.states[state] > 0 || asked.state === state);
  const today = todayInNewYork();
  return <div className="contracts-page">
    <div className="page-heading"><div><h1>{t("Projects")}</h1></div></div>
    {params.saved === "deleted" && <p className="notice success" role="status">{t("Project moved to Trash.")}</p>}
    <nav className={`contract-counters${money ? "" : " few-counters"}`} aria-label={t("Project summary")}>
      {counter(at({ state: "active" }), asked.state === "active", `${summary.states.active} / ${summary.total}`, t("Active jobs"), "blue")}
      {counter(at({ state: "overdue" }), asked.state === "overdue", summary.states.overdue, t("Overdue"), "red")}
      {summary.value_cents !== null && counter(at({ sort: "cost", dir: "desc" }, false), asked.sort === "cost" && asked.dir === "desc", usd(summary.value_cents), t("Total contract value"), "green")}
      {summary.billed_cents !== null && <Link href="/admin/invoices"><strong>{usd(summary.billed_cents)}</strong><span className="ink-gold">{t("Billed")}</span></Link>}
      {counter(at({ state: "permitted" }), asked.state === "permitted", summary.states.permitted, t("Permitted jobs"), "gray")}
    </nav>
    <div className="contract-tools no-print">
      <span className="heading-actions">
        {manage && <Link href={`${base}/new`} className={buttonClass({ variant: "primary" })}><Plus size={16} aria-hidden="true" />{t("New project")}</Link>}
        {timeline ? <Link href={at(asked, false)} className={buttonClass()}><List size={16} aria-hidden="true" />{t("Show as a list")}</Link>
          : <Link href={`${base}?${new URLSearchParams([...projectParams({ ...asked, sort: undefined, dir: undefined }), ["view", "timeline"]])}`} className={buttonClass()}><ChartNoAxesGantt size={16} aria-hidden="true" />{t("Show as a timeline")}</Link>}
        {viewer.role === "admin" && <Link href="/admin/project-statuses" className={buttonClass()}><Tags size={16} aria-hidden="true" />{t("Statuses")}</Link>}
      </span>
      <FilterPanel list="project" base={base} count={active}>
        <form action={base} className="contract-filters">
          {(["q", "state", "status"] as const).map((name) => asked[name] && <input key={name} type="hidden" name={name} value={asked[name]} />)}
          {timeline && <input type="hidden" name="view" value="timeline" />}
          {asked.customer && <input type="hidden" name="customer" value={asked.customer} />}
          <div className="form-grid">
            {manage && <label className="field">{t("Member")}<select name="member" defaultValue={asked.member}><option value="">{t("Anyone")}</option><option value={viewer.id}>{t("Me")}</option>{staff.filter(({ id }) => id !== viewer.id).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
            <label className="field">{t("Billing type")}<select name="billing" defaultValue={asked.billing}><option value="">{t("Any")}</option>{Object.entries(billingTypes).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}</select></label>
            <span className="field-pair"><label className="field">{t("Starts from")}<input type="date" name="start_from" defaultValue={asked.start_from} /></label><label className="field">{t("to")}<input type="date" name="start_to" defaultValue={asked.start_to} /></label></span>
            <span className="field-pair"><label className="field">{t("Deadline from")}<input type="date" name="deadline_from" defaultValue={asked.deadline_from} /></label><label className="field">{t("to")}<input type="date" name="deadline_to" defaultValue={asked.deadline_to} /></label></span>
            <TagFilter list="project" value={asked.tag} />
          </div>
          <div className="form-actions"><Button variant="primary">{t("Apply filters")}</Button>{active > 0 && <Link href={at({ q: asked.q, state: asked.state, status: asked.status })} className={buttonClass()}>{t("Clear filters")}</Link>}</div>
        </form>
      </FilterPanel>
    </div>
    <nav className="status-chips no-print" aria-label={t("Show")}>
      <Link href={at({ ...asked, status: "", state: "" })} aria-current={!asked.status && !asked.state ? "page" : undefined}><strong>{summary.total}</strong>{t("All")}</Link>
      {mine.map((state) => <Link key={state} href={at({ ...asked, state, status: "" })} aria-current={asked.state === state ? "page" : undefined}><strong>{summary.states[state]}</strong>{t(projectStates[state])}</Link>)}
      {chips.map((chip) => <Link key={chip.key} href={at({ ...asked, status: chip.key, state: "" })} aria-current={asked.status === chip.key ? "page" : undefined}><strong>{chip.count}</strong><span className="status-dot" style={{ background: chip.color }} aria-hidden="true" />{chip.label}</Link>)}
    </nav>
    <Panel className="contract-list">
      {chart && <div className="gantt-panel"><Gantt label={t("Timeline of all projects")} today={today} empty={t("No project here has a start date or a deadline yet.")}
        groups={[{ id: "all", name: "", bars: chart.data.map((row) => ({ id: String(row.id), name: row.name, href: `${base}/${row.id}`, from: row.starts_on, to: row.ends_on, tone: row.phase, color: row.color, percent: row.progress, note: [row.customer, t(row.status)].filter(Boolean).join(" · ") })) }]} />
        {chart.meta.total > chart.data.length && <p className="muted">{t("The first {count} of {total} projects. Filter to see others.", { count: chart.data.length, total: chart.meta.total })}</p>}</div>}
      {records && <ProjectsTable rows={records.data} fields={records.fields} statuses={summary.statuses} meta={records} per={per} filters={filters} prefs={prefs} today={today} money={money} manage={manage} customers={can(viewer, "customers.manage")}
        search={<form action={base} className="search-inline" role="search">
          {[...projectParams({ ...asked, q: "" }).entries()].map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <label className="search-field"><Search size={16} aria-hidden="true" /><span className="visually-hidden">{t("Search projects")}</span><input name="q" type="search" defaultValue={asked.q} maxLength={100} placeholder={t("Search projects…")} /></label>
        </form>}
        empty={<div className="empty-state"><FolderOpen size={28} aria-hidden="true" /><h3>{filtered ? t("Nothing matches") : t("No projects found")}</h3>
          <p>{filtered ? <Link href={base}>{t("Show all of them")}</Link> : t("Projects you can access will appear here.")}</p></div>} />}
    </Panel>
  </div>;
}
