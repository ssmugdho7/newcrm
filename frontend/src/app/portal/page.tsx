import Link from "next/link";
import { ArrowRight, CalendarDays, FileText, FolderOpen, HardHat, Headphones, MessageCircleQuestion } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { AnnouncementFeed } from "@/components/announcements/feed";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, requireUser } from "@/lib/api";
import { formatDate, portalCan, portalPermissions, type PortalPermission, type Project, type Page } from "@/lib/crm";
import { businessZone, dayKey, timeRange, type PortalAppointment } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";

const monthShort = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", timeZone: businessZone }).format(new Date(iso));
const dayLabel = (iso: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: businessZone }).format(new Date(iso));
const dayNumber = (iso: string) => new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: businessZone }).format(new Date(iso));

export const metadata = { title: "Customer portal" };
const projectStatuses: Record<string, string> = { planning: "Planning", in_progress: "In progress", completed: "Completed" };

export default async function Portal({ searchParams }: { searchParams: Promise<{ page?: string; unavailable?: string }> }) {
  const user = await requireUser("customer");
  const { page, unavailable } = await searchParams;
  const may = (right: PortalPermission) => portalCan(user, right);
  const missing = unavailable && unavailable in portalPermissions ? portalPermissions[unavailable as keyof typeof portalPermissions].label : null;
  const pageNumber = page && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const total = (path: string) => crmApi<{ meta?: { total: number } }>(path).then((result) => result.meta?.total ?? 0).catch(() => null);
  const noProjects: { data: Project[]; meta?: Page<Project>["meta"] } = { data: [] };
  const [{ data, meta }, documents, waiting, appointments] = await Promise.all([
    may("projects") ? crmApi<{ data: Project[]; meta?: Page<Project>["meta"] }>(`/portal/projects?page=${pageNumber}`) : noProjects,
    may("invoices") || may("estimates") ? total("/portal/documents?page=1") : null,
    may("support") ? total("/support/tickets?page=1&status=awaiting_customer") : null,
    crmApi<{ data: PortalAppointment[] }>("/portal/appointments").then((result) => result.data).catch(() => []),
  ]);
  const today = dayKey(new Date(requestTime()));
  const upcoming = appointments.filter((a) => a.status === "scheduled" && dayKey(a.ends_at) >= today).slice(0, 4);
  const glance = [
    may("projects") && { label: "Projects", value: meta?.total ?? data.length, href: "/portal", icon: FolderOpen, tone: "blue" },
    (may("invoices") || may("estimates")) && { label: "Shared documents", value: documents, href: "/portal/documents", icon: FileText, tone: "violet" },
    may("support") && { label: "Tickets waiting on you", value: waiting, href: "/portal/support?status=awaiting_customer", icon: MessageCircleQuestion, tone: waiting ? "gold" : "green" },
  ].filter((item) => item !== false);
  return <>
      <div className="overview-banner">
        <div><p className="eyebrow">Customer portal</p><h1>Welcome, {user.name.split(/\s+/)[0]}</h1><p>See the latest status of your Smart Choice projects.</p></div>
        <HardHat size={52} className="portal-banner-icon" aria-hidden="true" />
      </div>
      <AnnouncementFeed allHref="/portal/announcements" />
      {missing && <p className="notice info" role="status">{missing} isn’t part of your portal access. Ask the main contact on your account or Smart Choice to turn it on.</p>}
      {glance.length > 0 && <section className="metrics portal-glance" aria-label="At a glance">
        {glance.map(({ label, value, href, icon: Icon, tone }) => <Link className="panel metric" href={href} key={label}>
          <span className={`metric-icon ${tone}`}><Icon size={19} aria-hidden="true" /></span><p>{label}</p><strong>{value === null ? "—" : <CountUp value={value} />}</strong>
        </Link>)}
      </section>}
      {upcoming.length > 0 && <Panel className="portal-visits" aria-labelledby="visits-heading">
        <header className="work-heading"><CalendarDays size={17} aria-hidden="true" /><h2 id="visits-heading">Upcoming visits</h2></header>
        <ol className="visit-list">{upcoming.map((visit) => <li key={visit.id}>
          <span className="visit-date" aria-hidden="true"><small>{monthShort(visit.starts_at)}</small><strong>{dayNumber(visit.starts_at)}</strong></span>
          <div><strong>{visit.title}</strong><p>{dayLabel(visit.starts_at)} · {timeRange(visit.starts_at, visit.ends_at)}{visit.location && <> · {visit.location}</>}</p>
            {visit.staff.length > 0 && <small>With {visit.staff.join(", ")}</small>}
            {visit.crew_update && dayKey(visit.crew_update.created_at) === today && <p className="visit-crew" role="status">{crewLine(visit.crew_update)}</p>}</div>
        </li>)}</ol>
        {may("support") && <p className="portal-visit-hint">Need to change a time? <Link href="/portal/support/new">Send us a message</Link>.</p>}
      </Panel>}
      {may("projects") ? <>
      <div className="page-heading"><div><h2>Your projects</h2><p>Open a project to see its progress, milestones and updates.</p></div>{may("support") && <nav aria-label="Quick links" className="portal-actions"><Link href="/portal/support/new" className={buttonClass({ variant: "primary" })}><Headphones size={16} />Get help</Link></nav>}</div>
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
      </> : <Panel className="empty-state"><FolderOpen size={28} /><h3>Projects aren’t shared with you</h3><p>Use the menu to open the parts of the portal your account gives you. Ask the main contact on your account if you need project updates.</p></Panel>}
  </>;
}

function crewLine(update: NonNullable<PortalAppointment["crew_update"]>) {
  if (update.kind === "on_the_way") return `Your crew is on the way${update.eta_minutes ? `, about ${update.eta_minutes} minutes out as of ${timeOf(update.created_at)}` : ""}.`;
  return update.kind === "arrived" ? `Your crew arrived at ${timeOf(update.created_at)}.` : "Your crew finished this visit.";
}

function timeOf(iso: string) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: businessZone }).format(new Date(iso));
}
