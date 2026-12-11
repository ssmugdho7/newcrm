"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { StaffCheckboxes } from "@/components/delivery/forms";
import { deleteBookingService, saveBookingHours, saveBookingService, saveBookingSettings, type BookingState } from "@/lib/booking-actions";
import { minutes, price, weekdayNames, type BookingHours, type BookingSettings, type BookingStaff } from "@/lib/booking";

function Notice({ state }: { state: BookingState }) {
  if (!state.message) return null;
  return <p className={`notice ${state.saved ? "success" : "error"}`} role={state.saved ? "status" : "alert"}>{state.message}</p>;
}

export function BookingSettingsForm({ settings }: { settings: BookingSettings["settings"] }) {
  const [state, action, pending] = useActionState(saveBookingSettings, {});
  return <form action={action} className="form-stack">
    <label className="checkbox-row"><input type="checkbox" name="is_enabled" defaultChecked={settings.is_enabled} /> Take bookings on the public page</label>
    <label className="field">Welcome text (optional)<textarea name="intro" rows={3} maxLength={2000} defaultValue={settings.intro ?? ""} /></label>
    <div className="form-grid">
      <label className="field">Days ahead customers can book<input name="days_ahead" type="number" min={1} max={365} required defaultValue={settings.days_ahead} /></label>
      <label className="field">Hours of notice before a visit<input name="min_notice_hours" type="number" min={0} max={336} required defaultValue={settings.min_notice_hours} /></label>
    </div>
    <label className="field">Closed days<textarea name="blocked_days" rows={2} defaultValue={settings.blocked_days.join("\n")} placeholder="2027-12-25" />
      <small className="field-hint">One date per line, as YYYY-MM-DD. Nobody can book on these days.</small></label>
    <Notice state={state} />
    <div><Button variant="primary" disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button></div>
  </form>;
}

type Service = BookingSettings["services"][number];

export function BookingServiceForm({ service, staff }: { service?: Service; staff: BookingStaff[] }) {
  const [state, action, pending] = useActionState(saveBookingService.bind(null, service?.id ?? null), {});
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  return <form action={action} className="form-stack" key={service ? undefined : state.saved ? "saved" : "new"}>
    <div className="form-grid">
      <label className="field">Service name<input name="name" required maxLength={150} defaultValue={service?.name} />{error("name")}</label>
      <label className="field">Price shown (optional)<input name="price" inputMode="decimal" defaultValue={service?.price_cents ? (service.price_cents / 100).toFixed(2) : ""} placeholder="Free" />{error("price")}</label>
    </div>
    <label className="field">Description (optional)<textarea name="description" rows={2} maxLength={3000} defaultValue={service?.description ?? ""} /></label>
    <div className="form-grid">
      <label className="field">Length in minutes<input name="duration_minutes" type="number" min={15} max={720} step={5} required defaultValue={service?.duration_minutes ?? 60} />{error("duration_minutes")}</label>
      <label className="field">Free time before<input name="buffer_before" type="number" min={0} max={240} step={5} defaultValue={service?.buffer_before ?? 0} /></label>
      <label className="field">Free time after<input name="buffer_after" type="number" min={0} max={240} step={5} defaultValue={service?.buffer_after ?? 0} /></label>
      <label className="field">Order<input name="sort_order" type="number" min={0} max={1000} defaultValue={service?.sort_order ?? 0} /></label>
    </div>
    <StaffCheckboxes name="staff_ids" legend="Who offers it" options={staff} selected={service?.staff_ids ?? []} />
    <label className="checkbox-row"><input type="checkbox" name="is_active" defaultChecked={service?.is_active ?? true} /> Show on the booking page</label>
    <Notice state={state} />
    <div className="form-actions"><Button variant={service ? "secondary" : "primary"} disabled={pending}>{pending ? "Saving…" : service ? "Save service" : "Add service"}</Button>
      {service && <DeleteDialog quiet label="Delete service" title={`Delete ${service.name}?`}
        description="It leaves the booking page. Appointments already booked keep their time." action={deleteBookingService.bind(null, service.id)} />}</div>
  </form>;
}

export function ServiceSummary({ service, staff }: { service: Service; staff: BookingStaff[] }) {
  const names = staff.filter((person) => service.staff_ids.includes(person.id)).map((person) => person.name);
  return <details className="booking-service"><summary><strong>{service.name}</strong>
    <span className="muted">{minutes(service.duration_minutes)} · {price(service.price_cents)} · {names.length ? names.join(", ") : "nobody offers it yet"}{service.is_active ? "" : " · hidden"}</span></summary>
    <BookingServiceForm service={service} staff={staff} />
  </details>;
}

/** A week of hours. For a staff member, leaving "own hours" off means they follow the company hours. */
export function BookingHoursForm({ userId, hours, company }: { userId: number | null; hours: BookingHours[]; company: BookingHours[] }) {
  const [state, action, pending] = useActionState(saveBookingHours.bind(null, userId), {});
  const shown = hours.length ? hours : company;
  const day = (weekday: number) => shown.find((row) => row.weekday === weekday);
  return <form action={action} className="form-stack">
    {userId !== null && <label className="checkbox-row"><input type="checkbox" name="own_hours" defaultChecked={hours.length > 0} /> Use their own hours instead of the company hours</label>}
    <div className="booking-hours">{[1, 2, 3, 4, 5, 6, 7].map((weekday) => {
      const row = day(weekday);
      return <fieldset key={weekday} className="booking-hours-row"><legend>{weekdayNames[weekday]}</legend>
        <label className="checkbox-row"><input type="checkbox" name={`open_${weekday}`} defaultChecked={row?.is_open ?? false} /> Open</label>
        <label className="field">Opens<input type="time" name={`opens_${weekday}`} defaultValue={row?.opens_at ?? "08:00"} step={1800} /></label>
        <label className="field">Closes<input type="time" name={`closes_${weekday}`} defaultValue={row?.closes_at ?? "17:00"} step={1800} /></label>
      </fieldset>;
    })}</div>
    <Notice state={state} />
    <div><Button disabled={pending}>{pending ? "Saving…" : "Save hours"}</Button></div>
  </form>;
}
