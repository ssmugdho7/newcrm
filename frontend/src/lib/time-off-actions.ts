"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireUser } from "./api";
import { fromLocalInput } from "./follow-up";

export type TimeOffState = { saved?: boolean; message?: string; fields?: Record<string, string[]> };

function failure(error: unknown): TimeOffState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
    if (error.status === 403) return { message: "You can't change this request." };
    if (error.status === 404) return { message: "This request is no longer available to you." };
  }
  return { message: "That didn't save. Try again." };
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function requestTimeOff(_: TimeOffState, form: FormData): Promise<TimeOffState> {
  await requireUser("staff");
  const startsAt = fromLocalInput(text(form, "starts_at"));
  const endsAt = fromLocalInput(text(form, "ends_at"));
  if (!startsAt) return { message: "Choose when your time off starts.", fields: { starts_at: ["Choose when your time off starts."] } };
  if (!endsAt) return { message: "Choose when your time off ends.", fields: { ends_at: ["Choose when your time off ends."] } };
  try {
    await crmApi("/time-off", { method: "POST", body: {
      leave_type: text(form, "leave_type"), subject: text(form, "subject"), starts_at: startsAt, ends_at: endsAt,
      reason: text(form, "reason") || null, recipient_ids: form.getAll("recipient_ids").map(Number).filter((id) => Number.isSafeInteger(id) && id > 0),
    } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/time-off");
  return { saved: true, message: "Request sent. You'll get a notification when it's decided." };
}

export async function decideTimeOff(id: number, _: TimeOffState, form: FormData): Promise<TimeOffState> {
  await requireUser("staff");
  const action = text(form, "action") === "decline" ? "decline" : "approve";
  try {
    await crmApi(`/time-off/${id}/decision`, { method: "POST", body: { action, note: text(form, "note") || null } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/time-off");
  return { saved: true, message: action === "approve" ? "Approved." : "Declined." };
}

export async function cancelTimeOff(id: number): Promise<TimeOffState> {
  await requireUser("staff");
  try {
    await crmApi(`/time-off/${id}/cancel`, { method: "POST", body: {} });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/time-off");
  return { saved: true, message: "Request cancelled." };
}
