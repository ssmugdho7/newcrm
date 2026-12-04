import Link from "next/link";
import { ArrowRight, CalendarDays, FileText, FolderOpen, HardHat, Headphones, MessageCircleQuestion } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import { formatDate, type Project, type Page } from "@/lib/crm";
import { businessZone, dayKey, timeRange, type PortalAppointment } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";

const monthShort = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", timeZone: businessZone }).format(new Date(iso));
const dayLabel = (iso: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: businessZone }).format(new Date(iso));
const dayNumber = (iso: string) => new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: businessZone }).format(new Date(iso));

export const metadata = { title: "Customer portal" };
const projectStatuses: Record<string, string> = { planning: "Planning", in_progress: "In progress", completed: "Completed" };

export default async function Portal({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireUser("customer");
  const { page } = await searchParams;
  const pageNumber = page && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const total = (path: string) => crmApi<{ meta?: { total: number } }>(path).then((result) => result.meta?.total ?? 0).catch(() => null);
  const [{ data, meta }, documents, waiting, appointments] = await Promise.all([
    crmApi<{ data: Project[]; meta?: Page<Project>["meta"] }>(`/portal/projects?page=${pageNumber}`),
    total("/portal/documents?page=1"),
    total("/support/tickets?page=1&status=awaiting_customer"),
    crmApi<{ data: PortalAppointment[] }>("/portal/appointments").then((result) => result.data).catch(() => []),
  ]);
  const today = dayKey(new Date(requestTime()));
  const upcoming = appointments.filter((a) => a.status === "scheduled" && dayKey(a.ends_at) >= today).slice(0, 4);
  const glance = [
    { label: "Projects", value: meta?.total ?? data.length, href: "/portal", icon: FolderOpen, tone: "blue" },
    { label: "Shared documents", value: documents, href: "/portal/documents", icon: FileText, tone: "violet" },
    { label: "Tickets waiting on you", value: waiting, href: "/portal/support?status=awaiting_customer", icon: MessageCircleQuestion, tone: waiting ? "gold" : "green" },
  ];
  return <>
      <div className="overview-banner">
        <div><p className="eyebrow">Customer portal</p><h1>Welcome, {user.name.split(/\s+/)[0]}</h1><p>See the latest status of your Smart Choice projects.</p></div>
        <HardHat size={52} className="portal-banner-icon" aria-hidden="true" />
      </div>
      <section className="metrics portal-glance" aria-label="At a glance">
        {glance.map(({ label, value, href, icon: Icon, tone }) => <Link className="panel metric" href={href} key={label}>
          <span className={`metric-icon ${tone}`}><Icon size={19} aria-hidden="true" /></span><p>{label}</p><strong>{value === null ? "—" : <CountUp value={value} />}</strong>
        </Link>)}
      </section>
      {upcoming.length > 0 && <Panel className="portal-visits" aria-labelledby="visits-heading">
        <header className="work-heading"><CalendarDays size={17} aria-hidden="true" /><h2 id="visits-heading">Upcoming visits</h2></header>
        <ol className="visit-list">{upcoming.map((visit) => <li key={visit.id}>
          <span className="visit-date" aria-hidden="true"><small>{monthShort(visit.starts_at)}</small><strong>{dayNumber(visit.starts_at)}</strong></span>
          <div><strong>{visit.title}</strong><p>{dayLabel(visit.starts_at)} · {timeRange(visit.starts_at, visit.ends_at)}{visit.location && <> · {visit.location}</>}</p>
            {visit.staff.length > 0 && <small>With {visit.staff.join(", ")}</small>}</div>
        </li>)}</ol>
        <p className="portal-visit-hint">Need to change a time? <Link href="/portal/support/new">Send us a message</Link>.</p>
      </Panel>}
      <div className="page-heading"><div><h2>Your projects</h2><p>Open a project to see its progress, milestones and updates.</p></div><nav aria-label="Quick links" className="portal-actions"><Link href="/portal/support/new" className={buttonClass({ variant: "primary" })}><Headphones size={16} />Get help</Link></nav></div>
      {data.length ? <div className="project-grid">{data.map((project) => <article className="panel project-card" key={project.id}>
        <div className="project-top"><span className="metric-icon blue"><FolderOpen size={19} /></span>
          <span className={`pill pill-${project.status}`}>{projectStatuses[project.status] ?? project.status}</span></div>
        <h3>{project.name}</h3>{project.summary && <p>{project.summary}</p>}
        <small><CalendarDays size={15} /> Updated {formatDate(project.updated_at)}</small><Link className="project-link" href={`/portal/projects/${project.id}`}>View project <ArrowRight size={15} /></Link>
      </article>)}</div> : <Panel className="empty-state"><FolderOpen size={28} /><h3>No projects yet</h3><p>Your projects will appear here once they’re available to your account.</p></Panel>}
      {meta && meta.last_page > 1 && <nav className="pager portal-pager" aria-label="Project pages">
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={`/portal?page=${meta.current_page - 1}`}>Previous</Link>}
        <span>Page {meta.current_page} of {meta.last_page}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={`/portal?page=${meta.current_page + 1}`}>Next</Link>}
      </nav>}
  </>;
}
