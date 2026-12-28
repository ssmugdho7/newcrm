import Link from "@/platform/link";
import { notFound } from "@/platform/navigation";
import { Brand } from "@/components/brand";
import { Panel } from "@/components/ui";
import { CancelBookingForm } from "@/components/booking/booking-form";
import { ApiError, crmApi } from "@/lib/api";
import type { PublicBooking } from "@/lib/booking";
import { dayKey, longDay, timeRange } from "@/lib/follow-up";

export const metadata = { title: "Your booking", robots: { index: false, follow: false } };

const statusText: Record<PublicBooking["status"], string> = {
  requested: "Requested. We'll email you once the team confirms it.",
  scheduled: "Confirmed.",
  completed: "This visit has taken place.",
  cancelled: "Cancelled.",
};

/** The private link from the booking emails (also legacy /appointly/appointment/{hash} links). */
export default async function BookingStatus({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { key } = await params;
  const { sent } = await searchParams;
  if (!/^[A-Za-z0-9]{32,64}$/.test(key)) notFound();
  const booking = await crmApi<{ data: PublicBooking }>(`/public/bookings/${key}`, { authenticated: false }).then((r) => r.data).catch((error) => {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  });
  return <div className="portal">
    <header className="portal-header"><Brand /></header>
    <main className="portal-main" id="main-content">
      <div className="page-heading"><div><h1>Your booking with {booking.company}</h1></div></div>
      {sent && <p className="notice success" role="status">Thank you{booking.name ? `, ${booking.name}` : ""}. Your request was sent, and we emailed you a copy.</p>}
      <Panel className="lead-form booking-page">
        <h2>{booking.title}</h2>
        <dl className="booking-summary">
          <div><dt>When</dt><dd>{longDay(dayKey(booking.starts_at))}, {timeRange(booking.starts_at, booking.ends_at)} Eastern</dd></div>
          {booking.staff && <div><dt>With</dt><dd>{booking.staff}</dd></div>}
          {booking.location && <div><dt>Where</dt><dd>{booking.location}</dd></div>}
          <div><dt>Status</dt><dd>{statusText[booking.status]}</dd></div>
        </dl>
        {booking.can_cancel && <CancelBookingForm bookingKey={key} />}
        {booking.status === "cancelled" && <p><Link href="/forms/booking">Book another time</Link></p>}
      </Panel>
    </main>
  </div>;
}
