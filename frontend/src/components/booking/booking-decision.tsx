"use client";
import { useActionState } from "react";
import { Check, Mail, Phone, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui";
import { decideBooking } from "@/lib/booking-actions";
import { useT } from "@/components/i18n-provider";

/** Who booked online: their details are only on the appointment, not on a lead or customer. */
export function BookingContact({ contact }: { contact: { name: string | null; email: string | null; phone: string | null } }) {
  const t = useT();
  return <dl className="appointment-facts booking-contact" aria-label={t("Booked online by")}>
    <div><dt><UserRound size={15} aria-label={t("Booked by")} /></dt><dd>{contact.name ?? t("Unknown")}<small>{t("Booked on the website")}</small></dd></div>
    {contact.email && <div><dt><Mail size={15} aria-label={t("Email")} /></dt><dd><a href={`mailto:${contact.email}`}>{contact.email}</a></dd></div>}
    {contact.phone && <div><dt><Phone size={15} aria-label={t("Phone")} /></dt><dd><a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a></dd></div>}
  </dl>;
}

/** Confirm or decline an online booking. The customer is emailed either way. */
export function BookingDecision({ id }: { id: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(decideBooking.bind(null, id), {});
  if (state.saved) return <p className="notice success" role="status">{t(state.message ?? "")}</p>;
  return <form action={action} className="form-stack booking-decision">
    <p className="muted">{t("This time was requested on the booking page. Confirm it, or decline it so the customer can choose another time.")}</p>
    <label className="field">{t("Note to the customer (optional)")}<textarea name="note" rows={2} maxLength={1000} placeholder={t("Anything they should know before the visit")} /></label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions">
      <Button variant="primary" name="decision" value="confirm" disabled={pending}><Check size={16} aria-hidden="true" />{pending ? t("Saving…") : t("Confirm")}</Button>
      <Button name="decision" value="decline" disabled={pending}><X size={16} aria-hidden="true" />{t("Decline")}</Button>
    </div>
  </form>;
}
