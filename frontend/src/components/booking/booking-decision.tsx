"use client";
import { useActionState } from "react";
import { Check, Mail, Phone, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui";
import { decideBooking } from "@/lib/booking-actions";

/** Who booked online: their details are only on the appointment, not on a lead or customer. */
export function BookingContact({ contact }: { contact: { name: string | null; email: string | null; phone: string | null } }) {
  return <dl className="appointment-facts booking-contact" aria-label="Booked online by">
    <div><dt><UserRound size={15} aria-label="Booked by" /></dt><dd>{contact.name ?? "Unknown"}<small>Booked on the website</small></dd></div>
    {contact.email && <div><dt><Mail size={15} aria-label="Email" /></dt><dd><a href={`mailto:${contact.email}`}>{contact.email}</a></dd></div>}
    {contact.phone && <div><dt><Phone size={15} aria-label="Phone" /></dt><dd><a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a></dd></div>}
  </dl>;
}

/** Confirm or decline an online booking. The customer is emailed either way. */
export function BookingDecision({ id }: { id: number }) {
  const [state, action, pending] = useActionState(decideBooking.bind(null, id), {});
  if (state.saved) return <p className="notice success" role="status">{state.message}</p>;
  return <form action={action} className="form-stack booking-decision">
    <p className="muted">This time was requested on the booking page. Confirm it, or decline it so the customer can choose another time.</p>
    <label className="field">Note to the customer (optional)<textarea name="note" rows={2} maxLength={1000} placeholder="Anything they should know before the visit" /></label>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions">
      <Button variant="primary" name="decision" value="confirm" disabled={pending}><Check size={16} aria-hidden="true" />{pending ? "Saving…" : "Confirm"}</Button>
      <Button name="decision" value="decline" disabled={pending}><X size={16} aria-hidden="true" />Decline</Button>
    </div>
  </form>;
}
