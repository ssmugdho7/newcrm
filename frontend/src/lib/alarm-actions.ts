"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireUser } from "./api";

export type AlarmState = { message?: string; saved?: boolean; fields?: Record<string, string[]>; stamp?: number };

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};

export async function saveAlarm(id: number | null, _: AlarmState, data: FormData): Promise<AlarmState> {
  await requireUser("staff");
  const task = Number(text(data, "task_id"));
  const body = {
    title: text(data, "title"), note: text(data, "note") || null, time: text(data, "time"),
    days: data.getAll("days").map(Number).filter((day) => Number.isInteger(day) && day >= 1 && day <= 7),
    timezone: text(data, "timezone"), sound: text(data, "sound"), email: data.get("email") === "on", active: data.get("active") === "on",
    task_id: Number.isSafeInteger(task) && task > 0 ? task : null,
  };
  if (!body.days.length) return { message: "Choose at least one day.", fields: { days: ["Choose at least one day."] } };
  try {
    await crmApi(id ? `/alarms/${id}` : "/alarms", { method: id ? "PUT" : "POST", body });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error instanceof ApiError && error.status === 404) return { message: "That alarm is gone. Reload the page." };
    return { message: "The alarm didn't save. Try again." };
  }
  revalidatePath("/admin/alarms");
  return { saved: true, message: id ? "Alarm saved." : "Alarm added.", stamp: Date.now() };
}

/** Stores the alarm's own sound clip (MP3, WAV, M4A or OGG, up to 3 MB) and switches the alarm to it. */
export async function uploadAlarmSound(id: number, _: AlarmState, data: FormData): Promise<AlarmState> {
  await requireUser("staff");
  const file = data.get("audio");
  if (!Number.isSafeInteger(id) || id < 1) return { message: "That alarm is gone. Reload the page." };
  if (!(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a sound file first." };
  if (file.size > 3 * 1024 * 1024) return { message: "That file is over 3 MB. Use a shorter clip." };
  const body = new FormData();
  body.append("audio", file, file.name);
  try {
    await crmApi(`/alarms/${id}/audio`, { method: "POST", body });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Use an MP3, WAV, M4A or OGG file." };
    if (error instanceof ApiError && error.status === 429) return { message: "Too many uploads in a row. Wait a minute and try again." };
    return { message: "The sound didn't upload. Try again." };
  }
  revalidatePath("/admin/alarms");
  return { saved: true, message: "Sound added. The alarm now plays it.", stamp: Date.now() };
}

export async function removeAlarmSound(id: number, _: AlarmState, data: FormData): Promise<AlarmState> {
  await requireUser("staff");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  if (!Number.isSafeInteger(id) || id < 1) return { message: "That alarm is gone. Reload the page." };
  try {
    await crmApi(`/alarms/${id}/audio`, { method: "DELETE" });
  } catch {
    return { message: "The sound wasn't removed. Try again." };
  }
  revalidatePath("/admin/alarms");
  return { saved: true };
}

export async function deleteAlarm(id: number, _: AlarmState, data: FormData): Promise<AlarmState> {
  await requireUser("staff");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  try {
    await crmApi(`/alarms/${id}`, { method: "DELETE" });
  } catch {
    return { message: "The alarm wasn't deleted. Try again." };
  }
  revalidatePath("/admin/alarms");
  return { saved: true };
}

/** Called from the ringing card. Returns false when the API refused, so the card stays up. */
export async function answerAlarm(id: number, snoozeMinutes: number | null): Promise<boolean> {
  await requireUser("staff");
  if (!Number.isSafeInteger(id) || id < 1) return false;
  try {
    if (snoozeMinutes) await crmApi(`/alarms/${id}/snooze`, { method: "POST", body: { minutes: snoozeMinutes } });
    else await crmApi(`/alarms/${id}/dismiss`, { method: "POST" });
  } catch {
    return false;
  }
  return true;
}

