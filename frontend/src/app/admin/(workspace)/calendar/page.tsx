import Link from "@/platform/link";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock3, Eye, Globe, Lock, Mail, MapPin, Pencil, Plus, UserRound, UsersRound, Video, Wrench } from "lucide-react";
import { Panel, buttonClass } from "@/components/ui";
import { ApiError, crmApi, early, getT, requireUser, translatedTitle } from "@/lib/api";
import { appointmentStatuses, dateTime, dayKey, longDay, monthGrid, shiftMonth, shortTime, timeRange, type Appointment } from "@/lib/follow-up";
import { requestTime } from "@/lib/work";
import { can } from "@/lib/crm";
import { BookingContact, BookingDecision } from "@/components/booking/booking-decision";
import type { CalendarEvent } from "@/lib/calendar-events";
import { useT } from "#use-t";
import { intlLocale } from "@/lib/i18n";

export const generateMetadata = translatedTitle("Calendar");

const notices: Record<string, string> = { booked: "Appointment booked. Everyone you added has been notified.", updated: "Appointment saved.", deleted: "Appointment moved to Trash.",
  "event-added": "Event added.", "event-updated": "Event saved.", "event-deleted": "Event deleted." };
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function Calendar({ searchParams }: { searchParams: Promise<{ month?: string; day?: string; appointment?: string; event?: string; mine?: string; saved?: string }> }) {
  const t = await getT();
  const user = await requireUser("staff");
  const query = await searchParams;
  const today = dayKey(new Date(requestTime()));
  const selectedId = query.appointment && /^\d{1,15}$/.test(query.appointment) ? Number(query.appointment) : null;
  const mine = query.mine === "1";
  const rangeOf = (cells: string[]) => new URLSearchParams({ from: cells[0], to: cells[cells.length - 1], ...(mine ? { mine: "1" } : {}) });
  const chosen = query.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : null;
  if (chosen) early(`/appointments?${rangeOf(monthGrid(chosen))}`, `/calendar-events?${rangeOf(monthGrid(chosen))}`);
  const selected = selectedId ? await crmApi<{ data: Appointment }>(`/appointments/${selectedId}`).then((r) => r.data).catch((error) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }) : null;
  const eventId = !selectedId && query.event && /^\d{1,15}$/.test(query.event) ? Number(query.event) : null;
  const selectedEvent = eventId ? await crmApi<{ data: CalendarEvent }>(`/calendar-events/${eventId}`).then((r) => r.data).catch((error) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }) : null;
  const focusDay = query.day && /^\d{4}-\d{2}-\d{2}$/.test(query.day) ? query.day : selected ? dayKey(selected.starts_at) : selectedEvent ? dayKey(selectedEvent.starts_at) : null;
  const month = chosen ?? (focusDay ?? today).slice(0, 7);
  const day = focusDay && focusDay.startsWith(month) ? focusDay : today.startsWith(month) ? today : `${month}-01`;
  const cells = monthGrid(month);
  const range = rangeOf(cells);
  const [{ data: appointments }, { data: events }] = await Promise.all([
    crmApi<{ data: Appointment[] }>(`/appointments?${range}`),
    crmApi<{ data: CalendarEvent[] }>(`/calendar-events?${range}`),
  ]);
  const eventsByDay = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    for (let key = dayKey(event.starts_at); key <= dayKey(event.ends_at ?? event.starts_at) && key <= cells[cells.length - 1]; key = nextDay(key)) {
      eventsByDay.set(key, [...(eventsByDay.get(key) ?? []), event]);
    }
  }
  const byDay = new Map<string, Appointment[]>();
  for (const appointment of appointments) {
    for (let key = dayKey(appointment.starts_at); key <= dayKey(appointment.ends_at) && key <= cells[cells.length - 1]; key = nextDay(key)) {
      byDay.set(key, [...(byDay.get(key) ?? []), appointment]);
    }
  }
  const href = (params: Record<string, string | undefined>) => {
    const search = new URLSearchParams(Object.entries({ month, ...(mine ? { mine: "1" } : {}), ...params }).filter((entry): entry is [string, string] => Boolean(entry[1])));
    return `/admin/calendar?${search}`;
  };
  const monthLabel = new Intl.DateTimeFormat(intlLocale(t.locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));
  const agenda = byDay.get(day) ?? [];
  const dayEvents = eventsByDay.get(day) ?? [];
  const upcoming = appointments.filter((a) => dayKey(a.starts_at) >= today && a.status === "scheduled").length;
  const requested = appointments.filter((a) => a.status === "requested" && dayKey(a.starts_at) >= today);

  return <>
    <div className="page-heading"><div><h1>{t("Calendar")}</h1><p>{upcoming ? t("{upcoming} upcoming in {monthLabel}.", { upcoming, monthLabel }) : t("Nothing else booked in {monthLabel}.", { monthLabel })}</p></div>
      <div className="calendar-tools">
        <nav className="segmented" aria-label={t("Whose appointments")}>
          <Link href={href({ mine: undefined, day: query.day })} aria-current={!mine ? "page" : undefined}>{t("Everyone")}</Link>
          <Link href={href({ mine: "1", day: query.day })} aria-current={mine ? "page" : undefined}>{t("Just mine")}</Link>
        </nav>
        {can(user, "appointments.manage") && <Link className={buttonClass()} href="/admin/calendar/booking"><Globe size={16} aria-hidden="true" />{t("Booking page")}</Link>}
        <Link className={buttonClass()} href={`/admin/calendar/events/new?date=${day}`}><CalendarPlus size={16} aria-hidden="true" />{t("Add event")}</Link>
        <Link className={buttonClass({ variant: "primary" })} href={`/admin/calendar/new?date=${day}`}><Plus size={16} aria-hidden="true" />{t("Book appointment")}</Link>
      </div>
    </div>
    {query.saved && notices[query.saved] && <p className="notice success" role="status">{t(notices[query.saved])}</p>}
    {requested.length > 0 && <p className="notice" role="status">{requested.length === 1 ? t("1 online booking is waiting for confirmation:") : t("{count} online bookings are waiting for confirmation:", { count: requested.length })}
      {requested.map((a, i) => <span key={a.id}>{i > 0 && ", "}<Link href={href({ day: dayKey(a.starts_at), appointment: String(a.id) })}>{a.title}</Link></span>)}.</p>}
    {selectedId && !selected && <p className="notice error" role="alert">{t("That appointment is no longer on your calendar.")}</p>}
    {eventId && !selectedEvent && <p className="notice error" role="alert">{t("That event is no longer on your calendar.")}</p>}
    <div className="calendar-layout">
      <Panel className="month-panel" aria-label={monthLabel}>
        <header className="month-head">
          <h2>{monthLabel}</h2>
          <nav className="week-nav" aria-label={t("Month")}>
            <Link className={buttonClass({ size: "compact" })} href={href({ month: shiftMonth(month, -1) })} aria-label={t("Previous month")}><ChevronLeft size={15} /></Link>
            <Link className={buttonClass({ size: "compact" })} href={href({ month: today.slice(0, 7), day: today })}>{t("Today")}</Link>
            <Link className={buttonClass({ size: "compact" })} href={href({ month: shiftMonth(month, 1) })} aria-label={t("Next month")}><ChevronRight size={15} /></Link>
          </nav>
        </header>
        <div className="month-grid" role="grid" aria-label={t("{monthLabel} appointments", { monthLabel })}>
          <div className="month-row weekdays" role="row">{weekdays.map((w) => <span key={w} role="columnheader">{t(w)}</span>)}</div>
          {Array.from({ length: cells.length / 7 }, (_, week) => <div className="month-row" role="row" key={week}>
            {cells.slice(week * 7, week * 7 + 7).map((cell) => {
              const items = byDay.get(cell) ?? [];
              const cellEvents = eventsByDay.get(cell) ?? [];
              const shownEvents = cellEvents.slice(0, Math.max(1, 3 - items.length));
              const shownItems = items.slice(0, Math.max(0, 3 - shownEvents.length));
              const hidden = items.length + cellEvents.length - shownItems.length - shownEvents.length;
              const total = items.length + cellEvents.length;
              const classes = ["month-cell", cell.slice(0, 7) !== month && "outside", cell === today && "today", cell === day && "selected"].filter(Boolean).join(" ");
              return <div key={cell} className={classes} role="gridcell" aria-selected={cell === day}>
                <Link className="cell-day" href={href({ day: cell })} aria-label={`${longDay(cell, t.locale)}${total ? total > 1 ? t(", {total} items", { total }) : t(", {total} item", { total }) : ""}`}>{Number(cell.slice(8))}</Link>
                {items.length > 0 && <span className="cell-dots" aria-hidden="true">{items.slice(0, 3).map((a) => <i key={a.id} className={`dot-${a.status}`} />)}</span>}
                <ul className="cell-items">{shownEvents.map((e) => <li key={`e${e.id}`}>
                  <Link className={`cal-chip cal-event${e.id === selectedEvent?.id ? " active" : ""}`} style={{ "--event": e.color ?? "#5f6b7a" } as React.CSSProperties} href={href({ day: cell, event: String(e.id) })} title={e.title}>
                    <time>{shortTime(e.starts_at)}</time><span>{e.title}</span></Link></li>)}
                  {shownItems.map((a) => <li key={a.id}>
                  <Link className={`cal-chip status-${a.status}${a.id === selected?.id ? " active" : ""}`} href={href({ day: cell, appointment: String(a.id) })} title={`${a.title}, ${timeRange(a.starts_at, a.ends_at, t.locale)}`}>
                    <time>{shortTime(a.starts_at)}</time><span>{a.title}</span></Link></li>)}
                  {hidden > 0 && <li><Link className="cal-more" href={href({ day: cell })}>{t("+{hidden} more", { hidden })}</Link></li>}
                </ul>
              </div>;
            })}
          </div>)}
        </div>
      </Panel>
      <aside className="calendar-side">
        {selected ? <AppointmentCard appointment={selected} back={href({ day })} /> : selectedEvent ? <EventCard event={selectedEvent} back={href({ day })} /> : <Panel className="work-panel agenda-panel" aria-labelledby="agenda-heading">
          <header className="work-heading"><CalendarDays size={17} aria-hidden="true" /><h2 id="agenda-heading">{day === today ? t("Today") : longDay(day, t.locale)}</h2>
            {day === today && <span className="work-count">{longDay(day, t.locale)}</span>}</header>
          {dayEvents.length > 0 && <ol className="agenda agenda-events" aria-label={t("Events")}>{dayEvents.map((e) => <li key={e.id} style={{ "--event": e.color ?? "#5f6b7a" } as React.CSSProperties}>
            <Link href={href({ day, event: String(e.id) })}>
              <span className="agenda-time"><strong>{shortTime(e.starts_at)}</strong>{e.ends_at && <small>{shortTime(e.ends_at)}</small>}</span>
              <span className="agenda-body"><strong>{e.title}</strong><small>{e.mine ? (e.is_public ? t("Your event, shared with everyone") : t("Your event")) : t("{name}, shared", { name: t(e.owner?.name ?? "Former staff") })}</small></span>
            </Link></li>)}</ol>}
          {agenda.length ? <ol className="agenda">{agenda.map((a) => <li key={a.id} data-row="" className={`status-${a.status}`}>
            <Link href={href({ day, appointment: String(a.id) })}>
              <span className="agenda-time"><strong>{shortTime(a.starts_at)}</strong><small>{shortTime(a.ends_at)}</small></span>
              <span className="agenda-body"><strong>{a.title}</strong>
                <small>{[a.location, a.attendees.map((p) => p.name.split(" ")[0]).join(", ")].filter(Boolean).join(" · ")}</small>
                {a.status !== "scheduled" && <span className={`pill pill-${a.status === "completed" ? "completed" : a.status === "requested" ? "review" : "lost"}`}>{t(appointmentStatuses[a.status])}</span>}</span>
            </Link></li>)}</ol>
            : dayEvents.length ? null : <div className="agenda-empty"><CalendarDays size={22} aria-hidden="true" /><p>{mine ? t("Nothing booked for you.") : t("Nothing booked.")}</p></div>}
          <Link className={buttonClass({ size: "compact", className: "agenda-add" })} href={`/admin/calendar/new?date=${day}`}><Plus size={14} aria-hidden="true" />{t("Book on this day")}</Link>
        </Panel>}
      </aside>
    </div>
  </>;
}

function nextDay(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function AppointmentCard({ appointment: a, back }: { appointment: Appointment; back: string }) {
  const t = useT();
  return <Panel className="work-panel appointment-card" aria-labelledby="appointment-heading">
    <Link className="back-link" href={back}><ChevronLeft size={15} aria-hidden="true" />{t("Back to the day")}</Link>
    <div className="appointment-title">
      <h2 id="appointment-heading">{a.title}</h2>
      <span className={`pill ${a.status === "scheduled" ? "pill-published" : a.status === "completed" ? "pill-completed" : a.status === "requested" ? "pill-review" : "pill-lost"}`}>{t(appointmentStatuses[a.status])}</span>
    </div>
    <dl className="appointment-facts">
      <div><dt><Clock3 size={15} aria-label={t("When")} /></dt><dd>{longDay(dayKey(a.starts_at), t.locale)}<small>{timeRange(a.starts_at, a.ends_at, t.locale)}</small></dd></div>
      {a.location && <div><dt><MapPin size={15} aria-label={t("Where")} /></dt><dd>{a.location}</dd></div>}
      {a.meeting_url && a.status !== "cancelled" && <div><dt><Video size={15} aria-label={t("Video call")} /></dt><dd><a href={a.meeting_url} target="_blank" rel="noopener noreferrer">{t("Join the video call")}</a></dd></div>}
      <div><dt><UsersRound size={15} aria-label={t("Who")} /></dt><dd>{a.attendees.map((p) => p.name).join(", ") || t("No one yet")}</dd></div>
      {a.service_type && <div><dt><Wrench size={15} aria-label={t("Type of work")} /></dt><dd>{a.service_type}</dd></div>}
      {a.client_visible && <div><dt><Eye size={15} aria-label={t("Portal")} /></dt><dd>{t("Visible in the customer portal")}</dd></div>}
      {a.notify_client && <div><dt><Mail size={15} aria-label={t("Crew emails")} /></dt><dd>{t("The customer is emailed when the crew is on the way")}</dd></div>}
    </dl>
    {(a.project || a.lead || a.customer) && <ul className="appointment-links">
      {a.project && <li><span>{t("Project")}</span><Link href={`/admin/projects/${a.project.id}`}>{a.project.name}</Link></li>}
      {a.lead && <li><span>{t("Lead")}</span><Link href={`/admin/leads/${a.lead.id}`}>{a.lead.name}</Link></li>}
      {a.customer && <li><span>{t("Customer")}</span>{a.customer.name}</li>}
    </ul>}
    {a.booked_online && a.contact && <BookingContact contact={a.contact} />}
    {a.notes && <p className="appointment-notes">{a.notes}</p>}
    {a.status === "requested" && a.can_edit && <BookingDecision id={a.id} />}
    {a.updates.length > 0 && <ol className="appointment-updates" aria-label={t("Crew updates")}>{a.updates.map((u) => <li key={u.id}>
      {u.text}{u.note && <>: {u.note}</>}<small>{dateTime(u.created_at, t.locale)}{u.emailed > 0 && ` · ${u.emailed > 1 ? t("emailed {emailed} contacts", { emailed: u.emailed }) : t("emailed {emailed} contact", { emailed: u.emailed })}`}</small></li>)}</ol>}
    {a.can_edit && <Link className={buttonClass({ size: "compact" })} href={`/admin/calendar/${a.id}`}><Pencil size={14} aria-hidden="true" />{t("Edit or reschedule")}</Link>}
  </Panel>;
}

function EventCard({ event: e, back }: { event: CalendarEvent; back: string }) {
  const t = useT();
  return <Panel className="work-panel appointment-card event-card" aria-labelledby="event-heading" style={{ "--event": e.color ?? "#5f6b7a" } as React.CSSProperties}>
    <Link className="back-link" href={back}><ChevronLeft size={15} aria-hidden="true" />{t("Back to the day")}</Link>
    <div className="appointment-title"><h2 id="event-heading">{e.title}</h2><span className="pill pill-closed">{e.is_public ? t("Shared event") : t("Private event")}</span></div>
    <dl className="appointment-facts">
      <div><dt><Clock3 size={15} aria-label={t("When")} /></dt><dd>{longDay(dayKey(e.starts_at), t.locale)}<small>{e.ends_at ? timeRange(e.starts_at, e.ends_at, t.locale) : shortTime(e.starts_at)}</small></dd></div>
      <div><dt><UserRound size={15} aria-label={t("Whose")} /></dt><dd>{e.mine ? t("You") : e.owner?.name ?? t("Former staff")}</dd></div>
      <div><dt>{e.is_public ? <UsersRound size={15} aria-label={t("Who sees it")} /> : <Lock size={15} aria-label={t("Who sees it")} />}</dt><dd>{e.is_public ? t("Everyone on the team sees it") : t("Only you see it")}</dd></div>
    </dl>
    {e.description && <p className="appointment-notes">{e.description}</p>}
    {e.can_edit && <Link className={buttonClass({ size: "compact" })} href={`/admin/calendar/events/${e.id}`}><Pencil size={14} aria-hidden="true" />{t("Edit event")}</Link>}
  </Panel>;
}
