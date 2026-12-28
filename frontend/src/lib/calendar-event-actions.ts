"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requireUser } from "./api";
import { dayKey, fromLocalInput } from "./follow-up";

export type EventState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

function failure(error: unknown): EventState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
    if (error.status === 403) return { message: "Only the person who added this event, or an administrator, can change it." };
    if (error.status === 404) return { message: "This event is no longer on your calendar." };
  }
  return { message: "That didn't save. Try again." };
}

export async function saveCalendarEvent(id: number | null, _: EventState, data: FormData): Promise<EventState> {
  await requireUser("staff");
  const startsAt = fromLocalInput(text(data, "starts_at"));
  if (!startsAt) return { message: "Choose when it starts.", fields: { starts_at: ["Choose when it starts."] } };
  const endsText = text(data, "ends_at");
  const endsAt = endsText ? fromLocalInput(endsText) : null;
  if (endsText && !endsAt) return { message: "Choose a valid end, or leave it empty.", fields: { ends_at: ["Choose a valid end, or leave it empty."] } };
  const color = text(data, "color");
  let saved: { data: { id: number; starts_at: string } };
  try {
    saved = await crmApi(id ? `/calendar-events/${id}` : "/calendar-events", {
      method: id ? "PUT" : "POST",
      body: { title: text(data, "title"), description: text(data, "description") || null, starts_at: startsAt, ends_at: endsAt, is_public: data.get("is_public") === "on", color: /^#[0-9a-f]{6}$/.test(color) ? color : null },
    });
  } catch (error) { return failure(error); }
  revalidatePath("/admin/calendar");
  redirect(`/admin/calendar?day=${dayKey(saved.data.starts_at)}&event=${saved.data.id}&saved=${id ? "event-updated" : "event-added"}`);
}

export async function deleteCalendarEvent(id: number, day: string, _: EventState, data: FormData): Promise<EventState> {
  await requireUser("staff");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/calendar-events/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error); }
  revalidatePath("/admin/calendar");
  redirect(`/admin/calendar?day=${/^\d{4}-\d{2}-\d{2}$/.test(day) ? day : ""}&saved=event-deleted`);
}
