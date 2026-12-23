"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, crmApi, requireUser } from "./api";
import { fromLocalInput, type NoteSubject, type Subject } from "./follow-up";

export type FollowUpState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

function failure(error: unknown, notFound = "This record is no longer available to you."): FollowUpState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
    if (error.status === 403) return { message: "You can't change this one." };
    if (error.status === 404) return { message: notFound };
  }
  return { message: "That didn't save. Try again." };
}

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();
const subjectPath = (subject: Subject) => `/admin/${{ lead: "leads", customer: "customers", project: "projects", task: "tasks", agreement: "agreements", sales_document: "sales", expense: "expenses", ticket: "support" }[subject.type]}/${subject.id}`;
const notePath = ({ type, id }: NoteSubject) => type === "personal" ? "/admin/notes" : type === "staff" ? `/admin/team/${id}` : subjectPath({ type, id });

function refreshSubject(subject: Subject) {
  revalidatePath(subjectPath(subject));
  revalidatePath("/admin/reminders");
  revalidatePath("/admin", "layout");
}

export async function saveAppointment(id: number | null, _: FollowUpState, data: FormData): Promise<FollowUpState> {
  await requireUser("staff");
  const startsAt = fromLocalInput(text(data, "starts_at"));
  const endsAt = fromLocalInput(text(data, "ends_at"));
  if (!startsAt) return { message: "Choose when it starts.", fields: { starts_at: ["Choose when it starts."] } };
  if (!endsAt) return { message: "Choose when it ends.", fields: { ends_at: ["Choose when it ends."] } };
  const number = (name: string) => (text(data, name) ? Number(text(data, name)) : null);
  const body = {
    title: text(data, "title"), starts_at: startsAt, ends_at: endsAt,
    location: text(data, "location") || null, meeting_url: text(data, "meeting_url") || null, notes: text(data, "notes") || null,
    customer_account_id: number("customer"), lead_id: number("lead"), project_id: number("project"),
    client_visible: data.get("client_visible") === "on",
    service_type: text(data, "service_type") || null,
    notify_client: data.get("notify_client") === "on",
    attendee_ids: data.getAll("attendees").map(Number).filter(Boolean),
    ...(id ? { status: text(data, "status") || "scheduled" } : {}),
  };
  let saved: { data: { id: number; starts_at: string } };
  try {
    saved = await crmApi(id ? `/appointments/${id}` : "/appointments", { method: id ? "PUT" : "POST", body });
  } catch (error) {
    return failure(error, "This appointment is no longer available to you.");
  }
  revalidatePath("/admin/calendar");
  revalidatePath("/admin");
  redirect(`/admin/calendar?appointment=${saved.data.id}&saved=${id ? "updated" : "booked"}`);
}

export async function deleteAppointment(id: number, _: FollowUpState, data: FormData): Promise<FollowUpState> {
  await requireUser("staff");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/appointments/${id}`, { method: "DELETE" });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/calendar");
  redirect("/admin/calendar?saved=deleted");
}

export async function addReminder(subject: Subject, _: FollowUpState, data: FormData): Promise<FollowUpState> {
  await requireUser("staff");
  const remindAt = fromLocalInput(text(data, "remind_at"));
  if (!remindAt) return { message: "Choose when to be reminded.", fields: { remind_at: ["Choose when to be reminded."] } };
  const note = text(data, "note");
  if (!note) return { message: "Say what to follow up on.", fields: { note: ["Say what to follow up on."] } };
  const people = data.getAll("assignee_ids").map(Number);
  try {
    await crmApi("/reminders", { method: "POST", body: { subject_type: subject.type, subject_id: subject.id, remind_at: remindAt, note, ...(people.length ? { assignee_ids: people } : {}) } });
  } catch (error) {
    return failure(error);
  }
  refreshSubject(subject);
  return { saved: true };
}

export async function setReminderDone(subject: Subject, id: number, done: boolean): Promise<FollowUpState> {
  await requireUser("staff");
  try {
    await crmApi(`/reminders/${id}`, { method: "PATCH", body: { done } });
  } catch (error) {
    return failure(error);
  }
  refreshSubject(subject);
  return { saved: true };
}

export async function removeReminder(subject: Subject, id: number): Promise<FollowUpState> {
  await requireUser("staff");
  try {
    await crmApi(`/reminders/${id}`, { method: "DELETE" });
  } catch (error) {
    return failure(error);
  }
  refreshSubject(subject);
  return { saved: true };
}

export async function logCall(subject: Subject, _: FollowUpState, data: FormData): Promise<FollowUpState> {
  await requireUser("staff");
  const calledAt = text(data, "called_at") ? fromLocalInput(text(data, "called_at")) : null;
  const minutes = text(data, "duration_minutes");
  try {
    await crmApi("/call-logs", {
      method: "POST", body: {
        subject_type: subject.type, subject_id: subject.id, direction: text(data, "direction"), outcome: text(data, "outcome"),
        phone: text(data, "phone") || null, notes: text(data, "notes") || null,
        duration_minutes: minutes ? Number(minutes) : null, ...(calledAt ? { called_at: calledAt } : {}),
      },
    });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(subjectPath(subject));
  return { saved: true };
}

export async function removeCall(subject: Subject, id: number): Promise<FollowUpState> {
  await requireUser("staff");
  try {
    await crmApi(`/call-logs/${id}`, { method: "DELETE" });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(subjectPath(subject));
  return { saved: true };
}

export async function saveNote(subject: NoteSubject, id: number | null, _: FollowUpState, data: FormData): Promise<FollowUpState> {
  await requireUser("staff");
  const body = text(data, "body");
  if (!body) return { message: "Write something first.", fields: { body: ["Write something first."] } };
  const note = { title: text(data, "title") || null, body, private: data.get("private") === "on" };
  try {
    await crmApi(id ? `/record-notes/${id}` : "/record-notes", { method: id ? "PATCH" : "POST", body: id ? note : { ...note, subject_type: subject.type, subject_id: subject.id } });
  } catch (error) {
    return failure(error, "This note is no longer available to you.");
  }
  revalidatePath(notePath(subject));
  if (subject.type === "agreement" || subject.type === "sales_document") revalidatePath("/admin", "layout");
  return { saved: true };
}

export async function pinNote(subject: NoteSubject, id: number, pinned: boolean): Promise<FollowUpState> {
  await requireUser("staff");
  try {
    await crmApi(`/record-notes/${id}`, { method: "PATCH", body: { pinned } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(notePath(subject));
  if (subject.type === "agreement" || subject.type === "sales_document") revalidatePath("/admin", "layout");
  return { saved: true };
}

export async function deleteNote(subject: NoteSubject, id: number, _: FollowUpState, data: FormData): Promise<FollowUpState> {
  await requireUser("staff");
  try {
    await crmApi(`/record-notes/${id}`, { method: "DELETE", body: { confirmation: text(data, "confirmation") } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(notePath(subject));
  if (subject.type === "agreement" || subject.type === "sales_document") revalidatePath("/admin", "layout");
  return { saved: true };
}

export async function markNotificationsRead(ids?: number[]): Promise<number | null> {
  await requireUser("staff");
  try {
    const result = await crmApi<{ unread: number }>("/notifications/read", { method: "POST", body: ids ? { ids } : {} });
    return result.unread;
  } catch {
    return null;
  }
}

export async function fetchNotifications(): Promise<{ data: import("./follow-up").CrmNotice[]; unread: number; chat_unread?: number; alarms?: import("./alarms").RingingAlarm[] } | null> {
  await requireUser("staff");
  try {
    return await crmApi("/notifications");
  } catch {
    return null;
  }
}

/** A crew member's "on my way", "arrived" or "done" update from the My jobs page. */
export async function postCrewUpdate(id: number, _: FollowUpState, data: FormData): Promise<FollowUpState> {
  await requireUser("staff");
  const kind = text(data, "kind");
  const eta = text(data, "eta_minutes");
  try {
    await crmApi(`/appointments/${id}/updates`, { method: "POST", body: {
      kind, eta_minutes: kind === "on_the_way" && eta ? Number(eta) : null, note: text(data, "note") || null,
    } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) return { message: "Too many updates at once. Wait a minute and try again." };
    return failure(error, "This visit is no longer on your list.");
  }
  revalidatePath("/admin/my-jobs");
  revalidatePath("/admin/calendar");
  return { saved: true };
}
