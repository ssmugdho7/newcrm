"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteCalendarEvent, saveCalendarEvent } from "@/lib/calendar-event-actions";
import { eventColors, type CalendarEvent } from "@/lib/calendar-events";
import { dayKey, toLocalInput } from "@/lib/follow-up";

/** Adds or edits a personal calendar event. Times are New York time, like the rest of the calendar. */
export function EventForm({ event, date }: { event?: CalendarEvent; date?: string }) {
  const [state, action, pending] = useActionState(saveCalendarEvent.bind(null, event?.id ?? null), {});
  const [color, setColor] = useState(event?.color ?? eventColors[0].value);
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{state.fields[name][0]}</small>;
  const day = event ? dayKey(event.starts_at) : date;
  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field span-2">Title<input name="title" required maxLength={150} defaultValue={event?.title} placeholder="Dentist, school pickup, office closed…" />{error("title")}</label>
      <label className="field">Starts<input name="starts_at" type="datetime-local" required defaultValue={event ? toLocalInput(event.starts_at) : date ? `${date}T09:00` : undefined} />{error("starts_at")}</label>
      <label className="field">Ends (optional)<input name="ends_at" type="datetime-local" defaultValue={event?.ends_at ? toLocalInput(event.ends_at) : undefined} />{error("ends_at")}</label>
    </div>
    <label className="field">Details (optional)<textarea name="description" rows={3} maxLength={5000} defaultValue={event?.description ?? ""} /></label>
    <fieldset className="event-colors">
      <legend>Color</legend>
      {eventColors.map((option) => <label key={option.value} className="event-swatch" style={{ "--swatch": option.value } as React.CSSProperties}>
        <input type="radio" name="color" value={option.value} checked={color === option.value} onChange={() => setColor(option.value)} /><span>{option.label}</span></label>)}
    </fieldset>
    <label className="checkbox-row"><input type="checkbox" name="is_public" defaultChecked={event?.is_public ?? false} /> Show it on everyone&apos;s calendar</label>
    <small className="field-hint">Otherwise only you see it. Customers never see these events.</small>
    {state.message && <p className="notice error" role="alert">{state.message}</p>}
    <div className="form-actions">
      {event && <DeleteDialog quiet label="Delete" title="Delete this event?" description="It disappears from the calendar. This can't be undone." action={deleteCalendarEvent.bind(null, event.id, day ?? "")} />}
      <Link className={buttonClass()} href={event ? `/admin/calendar?day=${day}&event=${event.id}` : day ? `/admin/calendar?day=${day}` : "/admin/calendar"}>Cancel</Link>
      <Button variant="primary" disabled={pending}>{pending ? "Saving…" : event ? "Save changes" : "Add event"}</Button>
    </div>
  </form></Panel>;
}
