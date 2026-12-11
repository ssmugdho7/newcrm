import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Panel } from "@/components/ui";
import { BookingHoursForm, BookingServiceForm, BookingSettingsForm, ServiceSummary } from "@/components/booking/booking-admin";
import { crmApi, requirePermission } from "@/lib/api";
import type { BookingSettings } from "@/lib/booking";

export const metadata = { title: "Booking page" };

/** Set up the public booking page: whether it takes bookings, the services, and the hours people can be booked. */
export default async function BookingPageSettings() {
  await requirePermission("appointments.manage");
  const { data } = await crmApi<{ data: BookingSettings }>("/booking/settings");
  const offering = data.staff.filter((person) => data.services.some((service) => service.staff_ids.includes(person.id)));
  return <>
    <Link className="back-link" href="/admin/calendar"><ArrowLeft size={16} /> Back to calendar</Link>
    <div className="page-heading"><div><h1>Booking page</h1>
      <p>Customers pick a service, a person and a free time. Each booking waits on the calendar until someone confirms it. Times are Eastern.</p></div>
      {data.settings.is_enabled && <Link className="back-link" href="/forms/booking" target="_blank">Open the booking page <ExternalLink size={14} aria-hidden="true" /></Link>}
    </div>
    <div className="delivery-stack">
      <Panel aria-labelledby="booking-settings"><h2 id="booking-settings">Page</h2>
        {!data.settings.is_enabled && <p className="muted">The page is off. Visitors see a &ldquo;not available&rdquo; message until you turn it on.</p>}
        <BookingSettingsForm settings={data.settings} /></Panel>
      <Panel aria-labelledby="booking-services"><h2 id="booking-services">Services</h2>
        {data.services.length ? <div className="booking-services">{data.services.map((service) => <ServiceSummary key={service.id} service={service} staff={data.staff} />)}</div>
          : <p className="muted">No services yet. Add the first one below.</p>}
        <details className="booking-service"><summary><strong>Add a service</strong></summary><BookingServiceForm staff={data.staff} /></details>
      </Panel>
      <Panel aria-labelledby="booking-hours"><h2 id="booking-hours">Company hours</h2>
        <p className="muted">Times start every 30 minutes. A visit and its free time before and after must fit inside these hours.</p>
        <BookingHoursForm userId={null} hours={data.hours.company} company={data.hours.company} /></Panel>
      {offering.length > 0 && <Panel aria-labelledby="booking-staff-hours"><h2 id="booking-staff-hours">Staff hours</h2>
        <p className="muted">Someone without their own hours can be booked whenever the company is open.</p>
        {offering.map((person) => <details key={person.id} className="booking-service"><summary><strong>{person.name}</strong>
          <span className="muted">{data.hours.staff[person.id]?.length ? "Own hours" : "Company hours"}</span></summary>
          <BookingHoursForm userId={person.id} hours={data.hours.staff[person.id] ?? []} company={data.hours.company} /></details>)}
      </Panel>}
    </div>
  </>;
}
