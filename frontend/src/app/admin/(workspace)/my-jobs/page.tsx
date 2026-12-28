import Link from "@/platform/link";
import { CalendarDays, Clock3, FolderOpen, MapPin, Video, Phone, Truck, UsersRound } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import { CrewUpdateButtons } from "@/components/follow-up/crew-jobs";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import { appointmentStatuses, dateTime, dayKey, longDay, timeRange, type CrewJob } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";
import { useT } from "#use-t";

export const generateMetadata = translatedTitle("My jobs");

export default async function MyJobs() {
  const t = await getT();
  const user = await requireUser("staff");
  const { data: jobs } = await crmApi<{ data: CrewJob[] }>("/my-jobs");
  const today = dayKey(new Date(requestTime()));
  const days = new Map<string, CrewJob[]>();
  for (const job of jobs) {
    const key = dayKey(job.starts_at) < today ? today : dayKey(job.starts_at);
    days.set(key, [...(days.get(key) ?? []), job]);
  }
  const todayCount = days.get(today)?.filter((job) => job.status === "scheduled").length ?? 0;

  return <>
    <div className="page-heading"><div><h1>{t("My jobs")}</h1>
      <p>{todayCount ? todayCount > 1 ? t("{todayCount} visits left today. Your visits for the next 7 days. Times are Eastern.", { todayCount }) : t("{todayCount} visit left today. Your visits for the next 7 days. Times are Eastern.", { todayCount }) : t("No more visits today. Your visits for the next 7 days. Times are Eastern.")}</p></div>
      <Link className={buttonClass()} href="/admin/calendar?mine=1"><CalendarDays size={16} aria-hidden="true" />{t("Open calendar")}</Link>
    </div>
    {jobs.length === 0 ? <Panel><div className="empty-state"><Truck aria-hidden="true" /><h3>{t("Nothing booked for you this week")}</h3>
      <p>{t("Visits where you're on the crew show up here, with buttons to tell the team and the customer you're on the way.")}</p></div></Panel>
      : [...days.entries()].map(([day, list]) => <section key={day} className="crew-day" aria-labelledby={`day-${day}`}>
        <h2 id={`day-${day}`}>{day === today ? t("Today") : longDay(day, t.locale)}</h2>
        <div className="crew-list">{list.map((job) => <CrewJobCard key={job.id} job={job} viewerId={user.id} />)}</div>
      </section>)}
  </>;
}

function CrewJobCard({ job, viewerId }: { job: CrewJob; viewerId: number }) {
  const t = useT();
  const latest = job.updates[0] ?? null;
  const phone = job.customer?.phone ?? job.lead?.phone ?? null;
  const others = job.crew.filter((member) => member.id !== viewerId);
  return <Panel className={`crew-job status-${job.status}`} aria-labelledby={`job-${job.id}`}>
    <header className="crew-job-head">
      <div><h3 id={`job-${job.id}`}><Link href={`/admin/calendar?appointment=${job.id}`}>{job.title}</Link></h3>
        {job.service_type && <span className="pill pill-draft">{job.service_type}</span>}</div>
      <span className={`pill ${job.status === "completed" ? "pill-completed" : latest ? "pill-published" : "pill-draft"}`}>
        {job.status !== "scheduled" ? t(appointmentStatuses[job.status]) : latest ? t({ on_the_way: t("On the way"), arrived: t("On site"), finished: t("Done") }[latest.kind]) : t("Not started")}</span>
    </header>
    <dl className="appointment-facts">
      <div><dt><Clock3 size={15} aria-label={t("When")} /></dt><dd>{timeRange(job.starts_at, job.ends_at, t.locale)}</dd></div>
      {job.meeting_url && <div><dt><Video size={15} aria-label={t("Video call")} /></dt><dd><a href={job.meeting_url} target="_blank" rel="noopener noreferrer">{t("Join the video call")}</a></dd></div>}
      {job.address && <div><dt><MapPin size={15} aria-label={t("Where")} /></dt><dd>{job.address}
        <small><a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(job.address)}`} target="_blank" rel="noopener noreferrer">{t("Directions")}</a></small></dd></div>}
      {(job.customer || job.lead) && <div><dt><Phone size={15} aria-label={t("Customer")} /></dt><dd>{job.customer?.name ?? job.lead?.name}
        {phone && <small><a href={`tel:${phone.replace(/[^\d+]/g, "")}`}>{phone}</a></small>}</dd></div>}
      {job.project && <div><dt><FolderOpen size={15} aria-label={t("Project")} /></dt><dd><Link href={`/admin/projects/${job.project.id}`}>{job.project.name}</Link></dd></div>}
      {others.length > 0 && <div><dt><UsersRound size={15} aria-label={t("Also going")} /></dt><dd>{t("With {others}", { others: others.map((member) => member.name).join(", ") })}</dd></div>}
    </dl>
    {job.notes && <p className="appointment-notes">{job.notes}</p>}
    {job.updates.length > 0 && <ol className="crew-updates" aria-label={t("Updates")}>{job.updates.slice(0, 4).map((update) => <li key={update.id}>
      <span>{update.text}{update.note && <>: {update.note}</>}{update.emailed > 0 && <small> · {t("customer emailed")}</small>}</span><time>{dateTime(update.created_at, t.locale)}</time></li>)}</ol>}
    {job.status === "scheduled" && job.can_update && <CrewUpdateButtons id={job.id} notifyClient={job.notify_client} lastKind={latest?.kind ?? null} />}
  </Panel>;
}
