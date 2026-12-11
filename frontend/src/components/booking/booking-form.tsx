"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { cancelBooking, submitBooking } from "@/lib/booking-actions";
import { shortTime } from "@/lib/follow-up";

/** The last step on the public page: pick one of the free times and say who you are. */
export function BookingDetailsForm({ serviceId, staffId, slots }: { serviceId: number; staffId: number; slots: string[] }) {
  const [state, action, pending] = useActionState(submitBooking, {});
  if (state.saved) return <p className="notice success" role="status">{state.message}</p>;
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <form action={action} className="form-stack">
    <input type="hidden" name="service_id" value={serviceId} />
    <input type="hidden" name="staff_id" value={staffId} />
    <fieldset className="booking-times"><legend>Time (Eastern)</legend>
      <div className="booking-time-grid">{slots.map((slot) => <label key={slot} className="booking-time">
        <input type="radio" name="starts_at" value={slot} required /><span>{shortTime(slot)}</span></label>)}</div>
      {error("starts_at")}
    </fieldset>
    <div className="form-grid">
      <label className="field">Your name<input name="name" required maxLength={190} autoComplete="name" />{error("name")}</label>
      <label className="field">Email<input name="email" type="email" required maxLength={254} autoComplete="email" />{error("email")}</label>
      <label className="field">Phone (optional)<input name="phone" type="tel" maxLength={50} autoComplete="tel" />{error("phone")}</label>
    </div>
    <label className="field">Address of the visit (optional)<input name="address" maxLength={255} autoComplete="street-address" />{error("address")}</label>
    <label className="field">What would you like to talk about? (optional)<textarea name="description" rows={3} maxLength={3000} />{error("description")}</label>
    {/* Hidden from people; bots that fill every field are dropped. */}
    <div aria-hidden="true" className="visually-hidden"><label>Company fax<input name="company_fax" tabIndex={-1} autoComplete="off" /></label></div>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div><Button variant="primary" disabled={pending}>{pending ? "Sending…" : "Request this time"}</Button></div>
  </form>;
}

export function CancelBookingForm({ bookingKey }: { bookingKey: string }) {
  const [state, action, pending] = useActionState(cancelBooking.bind(null, bookingKey), {});
  if (state.saved) return <p className="notice success" role="status">{state.message}</p>;
  return <details className="booking-cancel"><summary>Cancel this booking</summary>
    <form action={action} className="form-stack">
      <label className="field">Reason (optional)<textarea name="reason" rows={2} maxLength={1000} /></label>
      {state.message && <p className="notice error" role="alert">{state.message}</p>}
      <div><Button variant="danger" disabled={pending}>{pending ? "Cancelling…" : "Cancel booking"}</Button></div>
    </form>
  </details>;
}
