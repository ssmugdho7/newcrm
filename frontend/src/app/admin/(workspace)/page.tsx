import Link from "next/link";
import { ArrowRight, CircleDot, Plus, Target, Trophy, UsersRound } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import { LeadTable } from "@/components/lead-table";
import { crmApi, requireUser } from "@/lib/api";
import type { Dashboard } from "@/lib/crm";

export const metadata = { title: "Overview" };

export default async function Overview() {
  const user = await requireUser("staff");
  const [{ data }, { data: notice }] = await Promise.all([
    crmApi<{ data: Dashboard }>("/dashboard"),
    crmApi<{ data: { title: string; message: string; tone: "info" | "success" | "warning" } | null }>("/addons/workspace-notice"),
  ]);
  const metrics = [
    { label: "Total leads", value: data.metrics.leads, icon: UsersRound, tone: "blue" },
    { label: "New leads", value: data.metrics.new_leads, icon: CircleDot, tone: "violet" },
    { label: "Qualified", value: data.metrics.qualified_leads, icon: Target, tone: "gold" },
    { label: "Won", value: data.metrics.won_leads, icon: Trophy, tone: "green" },
  ];
  return <>
    {notice && <section className={`notice workspace-notice ${notice.tone}`} aria-label="Workspace notice">
      <strong>{notice.title}</strong><p>{notice.message}</p>
    </section>}
    <div className="overview-banner">
      <div><p className="eyebrow">Pipeline overview</p><h1>Welcome, {user.name.split(/\s+/)[0]}</h1>
        <p>Track new inquiries and see which leads need attention.</p></div>
      <Link href="/admin/leads/new" className={buttonClass({ className: "banner-button" })}><Plus size={18} /> New lead</Link>
    </div>
    <section className="metrics" aria-label="Lead totals">
      {metrics.map(({ label, value, icon: Icon, tone }) => <article className="panel metric" key={label}>
        <span className={`metric-icon ${tone}`}><Icon size={19} /></span><p>{label}</p><strong>{value}</strong>
      </article>)}
    </section>
    <Panel>
      <div className="panel-heading"><div><h2>Recent leads</h2><p>Latest inquiries in your workspace</p></div>
        <Link href="/admin/leads" className={buttonClass()}>View all <ArrowRight size={16} /></Link></div>
      <LeadTable leads={data.recent_leads} />
    </Panel>
  </>;
}
