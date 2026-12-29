import Link from "@/platform/link";
import { ArrowRight, CalendarDays, FileText, FolderOpen, HardHat, Headphones, MessageCircleQuestion, ShoppingBag } from "lucide-react";
import { CountUp } from "@/components/count-up";
import { AnnouncementFeed } from "@/components/announcements/feed";
import { Panel, buttonClass } from "@/components/ui";
import { crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import { storeOpen } from "@/lib/store-server";
import type { T } from "@/lib/i18n";
import { intlLocale } from "@/lib/i18n";
import { formatDate, portalCan, portalPermissions, type PortalPermission, type Project, type Page } from "@/lib/crm";
import { businessZone, dayKey, timeRange, type PortalAppointment } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";

const monthShort = (iso: string, t: T) => new Intl.DateTimeFormat(intlLocale(t.locale), { month: "short", timeZone: businessZone }).format(new Date(iso));
const dayLabel = (iso: string, t: T) => new Intl.DateTimeFormat(intlLocale(t.locale), { weekday: "short", month: "short", day: "numeric", timeZone: businessZone }).format(new Date(iso));
const dayNumber = (iso: string) => new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: businessZone }).format(new Date(iso));

export const generateMetadata = translatedTitle("Customer portal");
const projectStatuses: Record<string, string> = { planning: "Planning", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" };

export default async function Portal({ searchParams }: { searchParams: Promise<{ page?: string; unavailable?: string }> }) {
  early("/announcements?unread=1", "/portal/appointments");
  const [user, t] = await Promise.all([requireUser("customer"), getT()]);
  const { page, unavailable } = await searchParams;
  const may = (right: PortalPermission) => portalCan(user, right);
  const missing = unavailable && unavailable in portalPermissions ? t(portalPermissions[unavailable as keyof typeof portalPermissions].label) : null;
  const pageNumber = page && /^\d{1,6}$/.test(page) ? Math.max(1, Number(page)) : 1;
  const total = (path: string) => crmApi<{ meta?: { total: number } }>(path).then((result) => result.meta?.total ?? 0).catch(() => null);
  const noProjects: { data: Project[]; meta?: Page<Project>["meta"] } = { data: [] };
  const [{ data, meta }, documents, waiting, appointments, storeIsOpen] = await Promise.all([
    may("projects") ? crmApi<{ data: Project[]; meta?: Page<Project>["meta"] }>(`/portal/projects?page=${pageNumber}`) : noProjects,
    may("invoices") || may("estimates") ? total("/portal/documents?page=1") : null,
    may("support") ? total("/support/tickets?page=1&status=awaiting_customer") : null,
    crmApi<{ data: PortalAppointment[] }>("/portal/appointments").then((result) => result.data).catch(() => []),
    may("invoices") ? storeOpen() : false,
  ]);
  const today = dayKey(new Date(requestTime()));
  const upcoming = appointments.filter((a) => a.status === "scheduled" && dayKey(a.ends_at) >= today).slice(0, 4);
  const glance = [
    may("projects") && { label: t("Projects"), value: meta?.total ?? data.length, href: "/portal", icon: FolderOpen, tone: "blue" },
    (may("invoices") || may("estimates")) && { label: t("Shared documents"), value: documents, href: "/portal/documents", icon: FileText, tone: "violet" },
    may("support") && { label: t("Tickets waiting on you"), value: waiting, href: "/portal/support?status=awaiting_customer", icon: MessageCircleQuestion, tone: waiting ? "gold" : "green" },
  ].filter((item) => item !== false);
  return <>
      <div className="overview-banner">
        <div><p className="eyebrow">{t("Customer portal")}</p><h1>{t("Welcome, {name}", { name: user.name.split(/\s+/)[0] })}</h1><p>{t("See the latest status of your Smart Choice projects.")}</p></div>
        <HardHat size={52} className="portal-banner-icon" aria-hidden="true" />
      </div>
      <AnnouncementFeed allHref="/portal/announcements" />
      {missing && <p className="notice info" role="status">{t("{area} isn’t part of your portal access. Ask the main contact on your account or Smart Choice to turn it on.", { area: missing })}</p>}
      {glance.length > 0 && <section className="metrics portal-glance" aria-label={t("At a glance")}>
        {glance.map(({ label, value, href, icon: Icon, tone }) => <Link className="panel metric" href={href} key={label}>
          <span className={`metric-icon ${tone}`}><Icon size={19} aria-hidden="true" /></span><p>{label}</p><strong>{value === null ? "—" : <CountUp value={value} />}</strong>
        </Link>)}
      </section>}
      {upcoming.length > 0 && <Panel className="portal-visits" aria-labelledby="visits-heading">
        <header className="work-heading"><CalendarDays size={17} aria-hidden="true" /><h2 id="visits-heading">{t("Upcoming visits")}</h2></header>
        <ol className="visit-list">{upcoming.map((visit) => <li key={visit.id}>
          <span className="visit-date" aria-hidden="true"><small>{monthShort(visit.starts_at, t)}</small><strong>{dayNumber(visit.starts_at)}</strong></span>
          <div><strong>{visit.title}</strong><p>{dayLabel(visit.starts_at, t)} · {timeRange(visit.starts_at, visit.ends_at, t.locale)}{visit.location && <> · {visit.location}</>}</p>
            {visit.meeting_url && visit.status !== "cancelled" && <p><a href={visit.meeting_url} target="_blank" rel="noopener noreferrer">{t("Join the video call")}</a></p>}
            {visit.staff.length > 0 && <small>{t("With {names}", { names: visit.staff.join(", ") })}</small>}
            {visit.crew_update && dayKey(visit.crew_update.created_at) === today && <p className="visit-crew" role="status">{crewLine(visit.crew_update, t)}</p>}</div>
        </li>)}</ol>
        {may("support") && <p className="portal-visit-hint">{t("Need to change a time?")} <Link href="/portal/support/new">{t("Send us a message")}</Link>.</p>}
      </Panel>}
      {may("projects") ? <>
      <div className="page-heading"><div><h2>{t("Your projects")}</h2><p>{t("Open a project to see its progress, milestones and updates.")}</p></div>{(may("support") || storeIsOpen) && <nav aria-label={t("Quick links")} className="portal-actions">{storeIsOpen && <Link href="/portal/store" className={buttonClass()}><ShoppingBag size={16} />{t("Order services")}</Link>}{may("support") && <Link href="/portal/support/new" className={buttonClass({ variant: "primary" })}><Headphones size={16} />{t("Get help")}</Link>}</nav>}</div>
      {data.length ? <div className="project-grid">{data.map((project) => <article className="panel project-card" key={project.id}>
        <div className="project-top"><span className="metric-icon blue"><FolderOpen size={19} /></span>
          <span className={`pill pill-${project.status}`}>{projectStatuses[project.status] ? t(projectStatuses[project.status]) : project.status}</span></div>
        <h3>{project.name}</h3>{project.summary && <p>{project.summary}</p>}
        <small><CalendarDays size={15} /> {t("Updated {date}", { date: formatDate(project.updated_at, t.locale) })}</small><Link className="project-link" href={`/portal/projects/${project.id}`}>{t("View project")} <ArrowRight size={15} /></Link>
      </article>)}</div> : <Panel className="empty-state"><FolderOpen size={28} /><h3>{t("No projects yet")}</h3><p>{t("Your projects will appear here once they’re available to your account.")}</p></Panel>}
      {meta && meta.last_page > 1 && <nav className="pager portal-pager" aria-label={t("Project pages")}>
        {meta.current_page > 1 && <Link className={buttonClass({ size: "compact" })} href={`/portal?page=${meta.current_page - 1}`}>{t("Previous")}</Link>}
        <span>{t("Page {page} of {pages}", { page: meta.current_page, pages: meta.last_page })}</span>
        {meta.current_page < meta.last_page && <Link className={buttonClass({ size: "compact" })} href={`/portal?page=${meta.current_page + 1}`}>{t("Next")}</Link>}
      </nav>}
      </> : <Panel className="empty-state"><FolderOpen size={28} /><h3>{t("Projects aren’t shared with you")}</h3><p>{t("Use the menu to open the parts of the portal your account gives you. Ask the main contact on your account if you need project updates.")}</p></Panel>}
  </>;
}

function crewLine(update: NonNullable<PortalAppointment["crew_update"]>, t: T) {
  if (update.kind === "on_the_way") return update.eta_minutes
    ? t("Your crew is on the way, about {minutes} minutes out as of {time}.", { minutes: update.eta_minutes, time: timeOf(update.created_at, t) })
    : t("Your crew is on the way.");
  return update.kind === "arrived" ? t("Your crew arrived at {time}.", { time: timeOf(update.created_at, t) }) : t("Your crew finished this visit.");
}

function timeOf(iso: string, t: T) {
  return new Intl.DateTimeFormat(intlLocale(t.locale), { hour: "numeric", minute: "2-digit", timeZone: businessZone }).format(new Date(iso));
}
