import Link from "@/platform/link";
import { ArrowRight, CircleDot, LayoutGrid, Plus, Target, Trophy, UsersRound } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import { LeadTable } from "@/components/lead-table";
import { CountUp } from "@/components/count-up";
import { AnnouncementFeed } from "@/components/announcements/feed";
import { DashboardCustomizer } from "@/components/dashboard/customize";
import { ComingUpWidget, InvoicesWidget, TasksWidget, TodosWidget } from "@/components/dashboard/widgets";
import { WorldClocksWidget } from "@/components/dashboard/world-clocks";
import { crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import type { Dashboard, DashboardWidget } from "@/lib/crm";
import { leadCatalog } from "@/lib/leads-server";
import { useT } from "#use-t";

export const generateMetadata = translatedTitle("Overview");

const areas: Record<string, string> = {
  "leads.view_all": "all leads", "leads.delete": "deleting leads", "customers.manage": "Customers", "projects.manage": "managing projects",
  "support.manage": "managing support", "files.manage": "Files", "sales.view": "Sales and finance", "sales.manage": "changing sales and finance", "purchasing.view": "Purchasing", "purchasing.manage": "changing purchasing", "knowledge_base.view": "the knowledge base", "knowledge_base.manage": "changing the knowledge base",
  "hr.manage": "Team and payroll", "training.manage": "changing training manuals", "appointments.manage": "everyone's appointments", "time_off.approve": "approving time off", "accounting.view": "Accounting", "accounting.manage": "changing the accounting books", "phone.use": "Phone and texts", "solar.manage": "Solar", admin: "workspace settings",
};

export default async function Overview({ searchParams }: { searchParams: Promise<{ denied?: string; customize?: string }> }) {
  early("/announcements?unread=1", "/dashboard", "/addons/workspace-notice", "/lead-catalog");
  const t = await getT();
  const user = await requireUser("staff");
  const { denied, customize } = await searchParams;
  const deniedArea = denied && Object.hasOwn(areas, denied) ? areas[denied] : null;
  const [{ data }, { data: notice }, catalog] = await Promise.all([
    crmApi<{ data: Dashboard }>("/dashboard"),
    crmApi<{ data: { title: string; message: string; tone: "info" | "success" | "warning" } | null }>("/addons/workspace-notice"),
    leadCatalog(),
  ]);
  const metrics = [
    { label: t("Total leads"), value: data.metrics.leads, icon: UsersRound, tone: "blue" },
    { label: t("New leads"), value: data.metrics.new_leads, icon: CircleDot, tone: "violet" },
    { label: t("Qualified"), value: data.metrics.qualified_leads, icon: Target, tone: "gold" },
    { label: t("Won"), value: data.metrics.won_leads, icon: Trophy, tone: "green" },
  ];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  // Each widget in the person's own order; hidden ones are skipped. Wide ones take the full row.
  const widgets: Record<DashboardWidget, { wide: boolean; render: () => React.ReactNode }> = {
    announcements: { wide: true, render: () => <AnnouncementFeed allHref="/admin/announcements" /> },
    lead_totals: { wide: true, render: () => <section className="metrics" aria-label={t("Lead totals")}>
      {metrics.map(({ label, value, icon: Icon, tone }) => <article className="panel metric" key={label}>
        <span className={`metric-icon ${tone}`}><Icon size={19} /></span><p>{label}</p><strong><CountUp value={value} /></strong>
      </article>)}
    </section> },
    pipeline_mix: { wide: true, render: () => <PipelineMix metrics={data.metrics} /> },
    my_todos: { wide: false, render: () => data.my_todos && <TodosWidget data={data.my_todos} /> },
    my_tasks: { wide: false, render: () => data.my_tasks && <TasksWidget data={data.my_tasks} today={today} /> },
    coming_up: { wide: false, render: () => data.coming_up && <ComingUpWidget data={data.coming_up} /> },
    unpaid_invoices: { wide: false, render: () => data.unpaid_invoices && <InvoicesWidget data={data.unpaid_invoices} /> },
    world_clocks: { wide: false, render: () => data.world_clocks && <WorldClocksWidget zones={data.world_clocks.zones} /> },
    recent_leads: { wide: true, render: () => <Panel>
      <div className="panel-heading"><div><h2>{t("Recent leads")}</h2><p>{t("Latest inquiries in your workspace")}</p></div>
        <Link href="/admin/leads" className={buttonClass()}>{t("View all")} <ArrowRight size={16} /></Link></div>
      <LeadTable leads={data.recent_leads} catalog={catalog} />
    </Panel> },
  };
  const shown = data.layout.order.filter((key) => !data.layout.hidden.includes(key) && widgets[key]);
  return <>
    {deniedArea && <p className="notice error" role="alert">{t("You don't have access to {deniedArea}. Ask an administrator if you need it.", { deniedArea })}</p>}
    {notice && <section className={`notice workspace-notice ${notice.tone}`} aria-label={t("Workspace notice")}>
      <strong>{notice.title}</strong><p>{t(notice.message)}</p>
    </section>}
    <div className="overview-banner">
      <div><p className="eyebrow">{t("Pipeline overview")}</p><h1>{t("Welcome, {name}", { name: user.name.split(/\s+/)[0] })}</h1>
        <p>{t("Track new inquiries and see which leads need attention.")}</p></div>
      <div className="banner-actions">
        <Link href={customize ? "/admin" : "/admin?customize=1"} className={buttonClass({ className: "banner-button banner-quiet" })} aria-current={customize ? "page" : undefined}>
          <LayoutGrid size={17} aria-hidden="true" /> {t("Customize")}</Link>
        <Link href="/admin/leads/new" className={buttonClass({ className: "banner-button" })}><Plus size={18} /> {t("New lead")}</Link>
      </div>
    </div>
    {customize && <DashboardCustomizer layout={data.layout} />}
    <div className="dash-grid">
      {shown.map((key) => <div key={key} className={widgets[key].wide ? "dash-cell wide" : "dash-cell"}>{widgets[key].render()}</div>)}
    </div>
    {shown.length === 0 && <div className="empty-state"><p>{t("Every widget is hidden.")} <Link href="/admin?customize=1">{t("Customize your overview")}</Link> {t("to bring some back.")}</p></div>}
  </>;
}

function PipelineMix({ metrics }: { metrics: Dashboard["metrics"] }) {
  const t = useT();
  const total = metrics.leads;
  if (!total) return null;
  const other = Math.max(0, total - metrics.new_leads - metrics.qualified_leads - metrics.won_leads);
  const parts = [
    { label: t("New"), value: metrics.new_leads, tone: "blue" },
    { label: t("Qualified"), value: metrics.qualified_leads, tone: "gold" },
    { label: t("Won"), value: metrics.won_leads, tone: "green" },
    { label: t("Contacted or lost"), value: other, tone: "muted" },
  ].filter((part) => part.value > 0);
  const winRate = Math.round((metrics.won_leads / total) * 100);
  return <Panel className="pipeline-mix">
    <div className="pipeline-mix-head"><h2>{t("Pipeline mix")}</h2><p><strong>{winRate}%</strong> {t("of leads won")}</p></div>
    <div className="pipeline-bar" role="img" aria-label={parts.map((part) => `${part.label}: ${part.value}`).join(", ")}>
      {parts.map((part, index) => <span key={part.label} className={`tone-${part.tone}`} style={{ flexGrow: part.value, animationDelay: `${index * 90}ms` }} />)}
    </div>
    <ul className="pipeline-legend">
      {parts.map((part) => <li key={part.label}><span className={`dot tone-${part.tone}`} aria-hidden="true" />{t(part.label)}<strong>{part.value}</strong></li>)}
    </ul>
  </Panel>;
}
