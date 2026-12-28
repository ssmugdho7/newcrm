"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireUser } from "./api";
import { parseDuration } from "./work";

export type WorkState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

function failure(error: unknown): WorkState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
    if (error.status === 403) return { message: "Only the author or a project manager can remove this." };
    if (error.status === 404) return { message: "This task is no longer available to you." };
    if (error.status === 409) return { message: "No timer is running." };
  }
  return { message: "That didn't save. Try again." };
}

function refresh(taskId?: number, projectId?: number | null) {
  if (taskId) revalidatePath(`/admin/tasks/${taskId}`);
  if (projectId) revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/time");
}

async function call(path: string, method: string, body?: unknown): Promise<WorkState> {
  await requireUser("staff");
  try {
    await crmApi(path, { method, body });
  } catch (error) {
    return failure(error);
  }
  return { saved: true };
}

export async function addChecklistItem(taskId: number, projectId: number | null, _: WorkState, data: FormData): Promise<WorkState> {
  const body = String(data.get("body") ?? "").trim();
  if (!body) return { message: "Type a checklist item first." };
  const result = await call(`/tasks/${taskId}/checklist`, "POST", { body });
  refresh(taskId, projectId);
  return result;
}

export async function setChecklistItem(taskId: number, projectId: number | null, itemId: number, done: boolean): Promise<WorkState> {
  const result = await call(`/task-checklist/${itemId}`, "PATCH", { done });
  refresh(taskId, projectId);
  return result;
}

export async function assignChecklistItem(taskId: number, projectId: number | null, itemId: number, person: number | null): Promise<WorkState> {
  const result = await call(`/task-checklist/${itemId}`, "PATCH", { assigned_to: person });
  refresh(taskId, projectId);
  return result;
}

/** Another item with the words of a saved one. */
export async function addSavedItem(taskId: number, projectId: number | null, body: string): Promise<WorkState> {
  const result = await call(`/tasks/${taskId}/checklist`, "POST", { body: String(body) });
  refresh(taskId, projectId);
  return result;
}

/** Keeps an item for every new task, or takes it off that list. */
export async function keepChecklistItem(taskId: number, body: string): Promise<WorkState> {
  const result = await call("/checklist-templates", "POST", { body: String(body) });
  refresh(taskId);
  return result;
}

export async function forgetChecklistItem(taskId: number, item: number): Promise<WorkState> {
  const result = await call(`/checklist-templates/${Number(item)}`, "DELETE");
  refresh(taskId);
  return result;
}

export async function removeChecklistItem(taskId: number, itemId: number): Promise<WorkState> {
  const result = await call(`/task-checklist/${itemId}`, "DELETE");
  refresh(taskId);
  return result;
}

export async function addComment(taskId: number, projectId: number | null, _: WorkState, data: FormData): Promise<WorkState> {
  const body = String(data.get("body") ?? "").trim();
  if (!body) return { message: "Write a comment first." };
  const result = await call(`/tasks/${taskId}/comments`, "POST", { body });
  refresh(taskId, projectId);
  return result;
}

export async function removeComment(taskId: number, commentId: number): Promise<WorkState> {
  const result = await call(`/task-comments/${commentId}`, "DELETE");
  refresh(taskId);
  return result;
}

export async function startTimer(taskId: number, projectId: number | null): Promise<WorkState> {
  const result = await call(`/tasks/${taskId}/timer`, "POST");
  refresh(taskId, projectId);
  revalidatePath("/admin", "layout");
  return result;
}

export async function stopTimer(): Promise<WorkState> {
  const result = await call("/timer/stop", "POST", {});
  revalidatePath("/admin", "layout");
  return result;
}

export async function logTime(taskId: number, projectId: number | null, _: WorkState, data: FormData): Promise<WorkState> {
  const minutes = parseDuration(String(data.get("duration") ?? ""));
  if (!minutes || minutes > 960) return { message: "Enter time like 1:30, 1h 30m or 90 (up to 16 hours).", fields: { minutes: ["Enter time like 1:30 or 90."] } };
  const result = await call(`/tasks/${taskId}/time`, "POST", { minutes, worked_on: data.get("worked_on"), note: String(data.get("note") ?? "").trim() || null });
  refresh(taskId, projectId);
  return result.saved ? { saved: true, message: "Time logged." } : result;
}

export async function removeTimeEntry(entryId: number, taskId?: number): Promise<WorkState> {
  const result = await call(`/time-entries/${entryId}`, "DELETE");
  refresh(taskId);
  return result;
}
