import Link from "next/link";
import { ArrowRight, CircleDot, Plus, Target, Trophy, UsersRound } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import { LeadTable } from "@/components/lead-table";
import { CountUp } from "@/components/count-up";
import { AnnouncementFeed } from "@/components/announcements/feed";
import { crmApi, requireUser } from "@/lib/api";
import type { Dashboard } from "@/lib/crm";
import { leadCatalog } from "@/lib/leads-server";

export const metadata = { title: "Overview" };

const areas: Record<string, string> = {
  "leads.view_all": "all leads", "leads.delete": "deleting leads", "customers.manage": "Customers", "projects.manage": "managing projects",
  "support.manage": "managing support", "files.manage": "Files", "sales.view": "Sales and finance", "sales.manage": "changing sales and finance", "purchasing.view": "Purchasing", "purchasing.manage": "changing purchasing", "knowledge_base.view": "the knowledge base", "knowledge_base.manage": "changing the knowledge base",
  "hr.manage": "Team and payroll", "training.manage": "changing training manuals", "appointments.manage": "everyone's appointments", "time_off.approve": "approving time off", admin: "workspace settings",
};

export default async function Overview({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const user = await requireUser("staff");
  const { denied } = await searchParams;
  const deniedArea = denied && Object.hasOwn(areas, denied) ? areas[denied] : null;
  const [{ data }, { data: notice }, catalog] = await Promise.all([
    crmApi<{ data: Dashboard }>("/dashboard"),
    crmApi<{ data: { title: string; message: string; tone: "info" | "success" | "warning" } | null }>("/addons/workspace-notice"),
    leadCatalog(),
  ]);
  const metrics = [
    { label: "Total leads", value: data.metrics.leads, icon: UsersRound, tone: "blue" },
    { label: "New leads", value: data.metrics.new_leads, icon: CircleDot, tone: "violet" },
    { label: "Qualified", value: data.metrics.qualified_leads, icon: Target, tone: "gold" },
    { label: "Won", value: data.metrics.won_leads, icon: Trophy, tone: "green" },
  ];
  return <>
    {deniedArea && <p className="notice error" role="alert">You don&apos;t have access to {deniedArea}. Ask an administrator if you need it.</p>}
    {notice && <section className={`notice workspace-notice ${notice.tone}`} aria-label="Workspace notice">
      <strong>{notice.title}</strong><p>{notice.message}</p>
    </section>}
    <div className="overview-banner">
      <div><p className="eyebrow">Pipeline overview</p><h1>Welcome, {user.name.split(/\s+/)[0]}</h1>
        <p>Track new inquiries and see which leads need attention.</p></div>
      <Link href="/admin/leads/new" className={buttonClass({ className: "banner-button" })}><Plus size={18} /> New lead</Link>
    </div>
    <AnnouncementFeed allHref="/admin/announcements" />
    <section className="metrics" aria-label="Lead totals">
      {metrics.map(({ label, value, icon: Icon, tone }) => <article className="panel metric" key={label}>
        <span className={`metric-icon ${tone}`}><Icon size={19} /></span><p>{label}</p><strong><CountUp value={value} /></strong>
      </article>)}
    </section>
    <PipelineMix metrics={data.metrics} />
    <Panel>
      <div className="panel-heading"><div><h2>Recent leads</h2><p>Latest inquiries in your workspace</p></div>
        <Link href="/admin/leads" className={buttonClass()}>View all <ArrowRight size={16} /></Link></div>
      <LeadTable leads={data.recent_leads} catalog={catalog} />
    </Panel>
  </>;
}

function PipelineMix({ metrics }: { metrics: Dashboard["metrics"] }) {
  const total = metrics.leads;
  if (!total) return null;
  const other = Math.max(0, total - metrics.new_leads - metrics.qualified_leads - metrics.won_leads);
  const parts = [
    { label: "New", value: metrics.new_leads, tone: "blue" },
    { label: "Qualified", value: metrics.qualified_leads, tone: "gold" },
    { label: "Won", value: metrics.won_leads, tone: "green" },
    { label: "Contacted or lost", value: other, tone: "muted" },
  ].filter((part) => part.value > 0);
  const winRate = Math.round((metrics.won_leads / total) * 100);
  return <Panel className="pipeline-mix">
    <div className="pipeline-mix-head"><h2>Pipeline mix</h2><p><strong>{winRate}%</strong> of leads won</p></div>
    <div className="pipeline-bar" role="img" aria-label={parts.map((part) => `${part.label}: ${part.value}`).join(", ")}>
      {parts.map((part, index) => <span key={part.label} className={`tone-${part.tone}`} style={{ flexGrow: part.value, animationDelay: `${index * 90}ms` }} />)}
    </div>
    <ul className="pipeline-legend">
      {parts.map((part) => <li key={part.label}><span className={`dot tone-${part.tone}`} aria-hidden="true" />{part.label}<strong>{part.value}</strong></li>)}
    </ul>
  </Panel>;
}
