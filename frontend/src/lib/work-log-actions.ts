"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireUser } from "./api";

export type WorkLogState = { saved?: boolean; message?: string; fields?: Record<string, string[]>; stamp?: number };

function failure(error: unknown): WorkLogState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
    if (error.status === 403) return { message: "Only the person who wrote this entry can change it." };
    if (error.status === 404) return { message: "This entry is no longer available." };
  }
  return { message: "That didn't save. Try again." };
}

function body(form: FormData) {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const minutes = text("minutes");
  return { worked_on: text("worked_on"), title: text("title"), description: text("description") || null,
    minutes: minutes === "" ? null : Number(minutes), category: text("category") || "other" };
}

export async function saveWorkLog(id: number | null, _: WorkLogState, form: FormData): Promise<WorkLogState> {
  await requireUser("staff");
  try {
    await crmApi(id ? `/work-log/${id}` : "/work-log", { method: id ? "PUT" : "POST", body: body(form) });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/work-log");
  return { saved: true, message: id ? "Entry updated." : "Added to your log.", stamp: Date.now() };
}

export async function deleteWorkLog(id: number, _: WorkLogState, form: FormData): Promise<WorkLogState> {
  await requireUser("staff");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/work-log/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/work-log");
  return { saved: true };
}
