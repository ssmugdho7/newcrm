import { intlLocale, type Locale } from "./i18n";
export type Ref = { id: number; name: string };
export type Appointment = {
  id: number; title: string; starts_at: string; ends_at: string; location: string | null; meeting_url: string | null; notes: string | null;
  status: AppointmentStatus; client_visible: boolean; customer: Ref | null; lead: Ref | null; project: Ref | null;
  attendees: Ref[]; created_by: number; can_edit: boolean;
  service_type: string | null; notify_client: boolean; updates: CrewUpdate[];
  booked_online?: boolean; contact?: { name: string | null; email: string | null; phone: string | null } | null;
};
export type PortalAppointment = {
  id: number; title: string; starts_at: string; ends_at: string; location: string | null; meeting_url: string | null; status: AppointmentStatus; staff: string[];
  service_type: string | null; crew_update: { kind: CrewUpdateKind; eta_minutes: number | null; text: string; created_at: string } | null;
};

export type CrewUpdateKind = "on_the_way" | "arrived" | "finished";
export type CrewUpdate = { id: number; kind: CrewUpdateKind; eta_minutes: number | null; note: string | null; emailed: number; by: string | null; text: string; created_at: string };
export type CrewJob = {
  id: number; title: string; service_type: string | null; starts_at: string; ends_at: string; location: string | null; meeting_url: string | null; address: string | null;
  notes: string | null; status: AppointmentStatus; notify_client: boolean;
  customer: (Ref & { phone: string | null }) | null; lead: (Ref & { phone: string | null }) | null; project: Ref | null;
  crew: Ref[]; updates: CrewUpdate[]; can_update: boolean;
};
export type AppointmentStatus = "requested" | "scheduled" | "completed" | "cancelled";
export const appointmentStatuses: Record<AppointmentStatus, string> = { requested: "Waiting for confirmation", scheduled: "Scheduled", completed: "Completed", cancelled: "Cancelled" };

export type SubjectType = "lead" | "customer" | "project" | "task" | "agreement" | "sales_document" | "expense" | "ticket";
export type Subject = { type: SubjectType; id: number };
/** What a note can be on: a record, or a team member (for people who manage the team). Personal notes are on the Notes page. */
export type NoteSubject = { type: "customer" | "project" | "agreement" | "sales_document" | "ticket" | "staff"; id: number };
export type Reminder = {
  id: number; note: string; remind_at: string; due: boolean; done: boolean;
  subject: Subject & { name: string; url: string }; for: Ref | null; set_by: string | null; mine: boolean;
};
export const subjectLabels: Record<SubjectType, string> = { lead: "Lead", customer: "Customer", project: "Project", task: "Task", agreement: "Contract or proposal", sales_document: "Estimate or invoice", expense: "Expense", ticket: "Support ticket" };

export type CallLog = {
  id: number; direction: "outbound" | "inbound"; outcome: CallOutcome; phone: string | null; duration_minutes: number | null;
  notes: string | null; called_at: string; by: Ref | null; can_delete: boolean;
  status?: string | null; disposition?: string | null; duration_seconds?: number | null; has_recording?: boolean;
};
export type CallOutcome = "answered" | "voicemail" | "no_answer" | "busy" | "wrong_number";
export const callOutcomes: Record<CallOutcome, string> = { answered: "Answered", voicemail: "Left voicemail", no_answer: "No answer", busy: "Busy", wrong_number: "Wrong number" };

export type RecordNote = {
  id: number; title: string | null; body: string; private: boolean; pinned: boolean; created_at: string; edited_at: string | null;
  by: string | null; can_edit: boolean; can_delete: boolean; color: string; /** Written with headings, lists or links: the small form here would lose them. */ formatted: boolean;
};

export type CrmNotice = { id: number; kind: string; title: string; body: string | null; url: string | null; read: boolean; created_at: string };

/** The business runs on New York time; every calendar view and form uses it so server and browser agree. */
export const businessZone = "America/New_York";

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: businessZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
});
function zoneParts(date: Date) {
  const parts = Object.fromEntries(partsFormatter.formatToParts(date).map((part) => [part.type, part.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour), minute: Number(parts.minute) };
}

/** YYYY-MM-DD of an instant, in business time. */
export function dayKey(iso: string | Date) {
  const p = zoneParts(typeof iso === "string" ? new Date(iso) : iso);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Value for an <input type="datetime-local"> in business time. */
export function toLocalInput(iso: string) {
  const p = zoneParts(new Date(iso));
  return `${dayKey(iso)}T${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

/** Reads "YYYY-MM-DDTHH:mm" as business time and returns an ISO instant, or null. */
export function fromLocalInput(value: string): string | null {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const p = zoneParts(new Date(guess));
    guess += wanted - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return new Date(guess).toISOString();
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Monday-first weeks covering the month that contains `day`. */
export function monthGrid(month: string) {
  const first = `${month}-01`;
  const weekday = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -weekday);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  return days.slice(0, days[35].slice(0, 7) === month ? 42 : 35);
}

export function shiftMonth(month: string, by: number) {
  const [year, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, m - 1 + by, 1));
  return date.toISOString().slice(0, 7);
}

export function timeRange(start: string, end: string, locale: Locale = "en") {
  const time = new Intl.DateTimeFormat(intlLocale(locale), { hour: "numeric", minute: "2-digit", timeZone: businessZone });
  return dayKey(start) === dayKey(end) ? `${time.format(new Date(start))} – ${time.format(new Date(end))}` : `${dateTime(start, locale)} – ${dateTime(end, locale)}`;
}

export function dateTime(iso: string, locale: Locale = "en") {
  return new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: businessZone }).format(new Date(iso));
}

export function shortTime(iso: string) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: businessZone }).format(new Date(iso)).replace(":00", "").replace(" ", "").toLowerCase();
}

export function longDay(day: string, locale: Locale = "en") {
  return new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
}

/** Upcoming quick picks for reminders, as datetime-local values. */
export function reminderPresets(now: number) {
  const today = dayKey(new Date(now));
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const inHour = toLocalInput(new Date(now + 60 * 60 * 1000).toISOString()).slice(0, 14) + "00";
  return [
    { label: "In 1 hour", value: inHour },
    { label: "Tomorrow 9 AM", value: `${addDays(today, 1)}T09:00` },
    { label: "Next Monday", value: `${addDays(today, 7 - weekday)}T09:00` },
  ];
}
