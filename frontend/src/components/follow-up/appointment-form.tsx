"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { Video } from "lucide-react";
import { Button, Panel, buttonClass } from "@/components/ui";
import { DeleteDialog } from "@/components/delete-dialog";
import { deleteAppointment, saveAppointment } from "@/lib/follow-up-actions";
import { appointmentStatuses, toLocalInput, type Appointment, type Ref } from "@/lib/follow-up";
import { useT } from "@/components/i18n-provider";

export type AppointmentOptions = { projects: (Ref & { customer_account_id: number })[]; leads: Ref[]; customers: Ref[]; staff: Ref[] };
type Defaults = { starts_at?: string; ends_at?: string; project?: string; lead?: string; customer?: string };

export function AppointmentForm({ appointment, options, viewerId, defaults = {} }: { appointment?: Appointment; options: AppointmentOptions; viewerId: number; defaults?: Defaults }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveAppointment.bind(null, appointment?.id ?? null), {});
  const [values, setValues] = useState({
    title: appointment?.title ?? "", location: appointment?.location ?? "", meeting_url: appointment?.meeting_url ?? "", notes: appointment?.notes ?? "",
    starts_at: appointment ? toLocalInput(appointment.starts_at) : defaults.starts_at ?? "",
    ends_at: appointment ? toLocalInput(appointment.ends_at) : defaults.ends_at ?? "",
    project: appointment?.project ? String(appointment.project.id) : defaults.project ?? "",
    lead: appointment?.lead ? String(appointment.lead.id) : defaults.lead ?? "",
    customer: appointment?.customer ? String(appointment.customer.id) : defaults.customer ?? "",
    status: appointment?.status ?? "scheduled", client_visible: appointment?.client_visible ?? false,
    service_type: appointment?.service_type ?? "", notify_client: appointment?.notify_client ?? false,
  });
  const [attendees, setAttendees] = useState<number[]>(appointment ? appointment.attendees.map((a) => a.id) : [viewerId]);
  const set = (name: keyof typeof values) => (event: { target: { value: string } }) => setValues({ ...values, [name]: event.target.value });
  const error = (name: string) => state.fields?.[name]?.[0] && <small className="field-error">{t(state.fields[name][0])}</small>;
  const project = options.projects.find((p) => String(p.id) === values.project);
  const customerId = project ? String(project.customer_account_id) : values.customer;
  const hasCustomer = Boolean(customerId);
  // Keep the end time an hour after the start until someone sets it themselves.
  const changeStart = (value: string) => {
    const next = { ...values, starts_at: value };
    if (value && (!values.ends_at || values.ends_at <= value || values.ends_at === shiftHour(values.starts_at))) next.ends_at = shiftHour(value);
    setValues(next);
  };
  const projectCustomer = project && (options.customers.find((c) => c.id === project.customer_account_id)?.name ?? "the project's customer");

  return <Panel className="lead-form"><form action={action} className="form-stack">
    <div className="form-grid">
      <label className="field span-2">{t("Title")}<input name="title" required maxLength={150} value={values.title} onChange={set("title")} placeholder={t("Countertop measurement")} />{error("title")}</label>
      <label className="field">{t("Starts")}<input type="datetime-local" name="starts_at" required value={values.starts_at} onChange={(e) => changeStart(e.target.value)} />{error("starts_at")}</label>
      <label className="field">{t("Ends")}<input type="datetime-local" name="ends_at" required value={values.ends_at} min={values.starts_at || undefined} onChange={set("ends_at")} />{error("ends_at")}</label>
      <label className="field span-2">{t("Type of work (optional)")}<input name="service_type" maxLength={100} list="service-types" value={values.service_type} onChange={set("service_type")} placeholder={t("Install, inspection, repair…")} />{error("service_type")}</label>
      <datalist id="service-types">{[t("Measurement"), t("Install"), t("Inspection"), t("Repair"), t("Delivery"), t("Estimate visit")].map((type) => <option key={type} value={type} />)}</datalist>
      <label className="field span-2">{t("Where")}<input name="location" maxLength={255} value={values.location} onChange={set("location")} placeholder={t("Address or phone")} />{error("location")}</label>
      <div className="field span-2 meeting-field"><label htmlFor="meeting-url">{t("Video call link (optional)")}</label>
        <div><input id="meeting-url" name="meeting_url" type="url" inputMode="url" maxLength={500} value={values.meeting_url} onChange={set("meeting_url")} placeholder={t("Paste a Google Meet or Zoom link")} autoComplete="off" aria-describedby="meeting-hint" />
          <Button type="button" onClick={() => setValues({ ...values, meeting_url: newRoom() })}><Video size={16} aria-hidden="true" />{t("Make a room")}</Button></div>
        {error("meeting_url")}<small id="meeting-hint" className="field-hint">{t("Make a room creates a free Jitsi Meet link. Anyone with the link can join, and the first person in may have to sign in to Jitsi to start the call.")}</small></div>
      {appointment && <label className="field">{t("Status")}<select name="status" value={values.status} onChange={set("status")}>
        {Object.entries(appointmentStatuses).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select>{error("status")}</label>}
    </div>
    <fieldset className="recurring-box">
      <legend>{t("Who's going")}</legend>
      <div className="attendee-picker">{options.staff.map((member) => {
        const on = attendees.includes(member.id);
        return <label key={member.id} className={on ? "chip selected" : "chip"}>
          <input type="checkbox" name="attendees" value={member.id} checked={on} onChange={() => setAttendees(on ? attendees.filter((id) => id !== member.id) : [...attendees, member.id])} />
          {member.name}{member.id === viewerId && ` ${t("(you)")}`}</label>;
      })}</div>
      {error("attendee_ids")}
      <small className="field-hint">{t("Everyone added gets a notification.")}</small>
    </fieldset>
    <fieldset className="recurring-box">
      <legend>{t("Link it (optional)")}</legend>
      <div className="form-grid">
        <label className="field">{t("Project")}<select name="project" value={values.project} onChange={set("project")}>
          <option value="">{t("No project")}</option>{options.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{error("project_id")}</label>
        <label className="field">{t("Lead")}<select name="lead" value={values.lead} onChange={set("lead")}>
          <option value="">{t("No lead")}</option>{options.leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>{error("lead_id")}</label>
        {options.customers.length > 0 && !project && <label className="field">{t("Customer")}<select name="customer" value={values.customer} onChange={set("customer")}>
          <option value="">{t("No customer")}</option>{options.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>{error("customer_account_id")}</label>}
      </div>
      {project && <small className="field-hint">{t("Linked to")} {projectCustomer} {t("through the project.")}</small>}
      <label className={hasCustomer ? "checkbox-row" : "checkbox-row disabled"}><input type="checkbox" name="client_visible" disabled={!hasCustomer} checked={hasCustomer && values.client_visible}
        onChange={(e) => setValues({ ...values, client_visible: e.target.checked })} /> {t("Show it in the customer's portal")}</label>
      {error("client_visible")}
      <label className={hasCustomer ? "checkbox-row" : "checkbox-row disabled"}><input type="checkbox" name="notify_client" disabled={!hasCustomer} checked={hasCustomer && values.notify_client}
        onChange={(e) => setValues({ ...values, notify_client: e.target.checked })} /> {t("Email the customer when the crew is on the way and when they arrive")}</label>
      {error("notify_client")}
    </fieldset>
    <label className="field">{t("Notes for the team")}<textarea name="notes" rows={3} maxLength={5000} value={values.notes} onChange={set("notes")} placeholder={t("Gate code, what to bring…")} /></label>
    {state.message && <p className="notice error" role="alert">{t(state.message)}</p>}
    <div className="form-actions">
      {appointment && <DeleteDialog label={t("Delete")} title={t("Delete this appointment?")} description={t("It moves to Trash and disappears from everyone's calendar. To keep a record, set the status to Cancelled instead.")} action={deleteAppointment.bind(null, appointment.id)} quiet />}
      <Link className={buttonClass()} href={appointment ? `/admin/calendar?appointment=${appointment.id}` : "/admin/calendar"}>{t("Cancel")}</Link>
      <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : appointment ? t("Save changes") : t("Book appointment")}</Button>
    </div>
  </form></Panel>;
}

/** A room name nobody can guess: 80 random bits. */
function newRoom() {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return `https://meet.jit.si/SmartChoice-${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function shiftHour(value: string) {
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return "";
  const hour = Number(match[2]) + 1;
  if (hour > 23) return `${match[1]}T23:59`;
  return `${match[1]}T${String(hour).padStart(2, "0")}:${match[3]}`;
}
