import Link from "@/platform/link";
import { ArrowLeft } from "lucide-react";
import { Brand } from "@/components/brand";
import { Panel } from "@/components/ui";
import { BookingDetailsForm } from "@/components/booking/booking-form";
import { crmApi } from "@/lib/api";
import { minutes, price, type BookingDay, type PublicBookingPage } from "@/lib/booking";
import { longDay } from "@/lib/follow-up";

export const metadata = { title: "Book an appointment", robots: { index: false, follow: false } };

type Query = { service?: string; staff?: string; date?: string; embed?: string };
const id = (value?: string) => value && /^\d{1,9}$/.test(value) ? Number(value) : null;

/**
 * The public booking page (legacy Appointly's /booking-link): choose a service, then who you'd like,
 * then a day and a free time. It can be embedded in an iframe with ?embed=1.
 */
export default async function BookingPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const embedded = query.embed === "1";
  const page = await crmApi<{ data: PublicBookingPage }>("/public/booking", { authenticated: false }).then((r) => r.data).catch(() => null);
  const link = (params: Query) => `/forms/booking?${new URLSearchParams(Object.entries({ ...params, embed: embedded ? "1" : undefined })
    .filter((entry): entry is [string, string] => Boolean(entry[1])))}`;

  const service = page?.services.find((item) => item.id === id(query.service)) ?? null;
  const staff = service ? service.staff.find((person) => person.id === id(query.staff)) ?? (service.staff.length === 1 ? service.staff[0] : null) : null;
  const days = service && staff ? await crmApi<{ data: { days: BookingDay[] } }>(`/public/booking/availability?${new URLSearchParams({ service: String(service.id), staff: String(staff.id) })}`, { authenticated: false })
    .then((r) => r.data.days).catch(() => [] as BookingDay[]) : [];
  const day = days.find((item) => item.date === query.date) ?? days[0] ?? null;

  let body;
  if (!page) {
    body = <p className="notice" role="status">Online booking isn&apos;t available right now. Please call or email us to set up a visit.</p>;
  } else if (!service) {
    body = <>
      <h2>Choose a service</h2>
      {page.services.length ? <ul className="booking-choices">{page.services.map((item) => <li key={item.id}><Link href={link({ service: String(item.id) })}>
        <strong>{item.name}</strong><span className="muted">{minutes(item.duration_minutes)} · {price(item.price_cents)}</span>
        {item.description && <span>{item.description}</span>}</Link></li>)}</ul> : <p className="muted">Nothing can be booked online right now. Please call us.</p>}
    </>;
  } else if (!staff) {
    body = <>
      <Link className="back-link" href={link({})}><ArrowLeft size={16} /> All services</Link>
      <h2>Who would you like to meet?</h2>
      <p className="muted">{service.name}, {minutes(service.duration_minutes)}.</p>
      <ul className="booking-choices">{service.staff.map((person) => <li key={person.id}><Link href={link({ service: String(service.id), staff: String(person.id) })}><strong>{person.name}</strong></Link></li>)}</ul>
    </>;
  } else {
    body = <>
      <Link className="back-link" href={link(service.staff.length > 1 ? { service: String(service.id) } : {})}><ArrowLeft size={16} /> {service.staff.length > 1 ? "Choose someone else" : "All services"}</Link>
      <h2>{service.name} with {staff.name}</h2>
      <p className="muted">{minutes(service.duration_minutes)} · {price(service.price_cents)}. Times are Eastern. The team confirms each request by email.</p>
      {!day ? <p className="notice" role="status">{staff.name} has no free times in the coming weeks. Please choose someone else or call us.</p> : <>
        <nav aria-label="Days with free times" className="booking-days">{days.slice(0, 21).map((item) => <Link key={item.date} href={link({ service: String(service.id), staff: String(staff.id), date: item.date })}
          aria-current={item.date === day.date ? "date" : undefined}>{longDay(item.date)}<small>{item.slots.length} time{item.slots.length > 1 ? "s" : ""}</small></Link>)}</nav>
        <h3>{longDay(day.date)}</h3>
        <BookingDetailsForm key={day.date} serviceId={service.id} staffId={staff.id} slots={day.slots} />
      </>}
    </>;
  }

  return <div className={embedded ? "lead-form-embed" : "portal"}>
    {!embedded && <header className="portal-header"><Brand /></header>}
    <main className={embedded ? undefined : "portal-main"} id="main-content">
      {!embedded && <div className="page-heading"><div><h1>Book an appointment{page ? ` with ${page.company}` : ""}</h1>
        {page?.intro && <p>{page.intro}</p>}</div></div>}
      <Panel className="lead-form booking-page">{body}</Panel>
    </main>
  </div>;
}
