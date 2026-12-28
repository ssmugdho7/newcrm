"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePortal, requireUser } from "./api";

export type FieldState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };

const valid = (value: number) => Number.isSafeInteger(value) && value > 0;
const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};

function failure(error: unknown, fallback: string): FieldState {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return { message: "You don't have access to this project." };
  if (error instanceof ApiError && error.status === 429) return { message: "Too many attempts. Wait a minute and try again." };
  return { message: fallback };
}

export async function uploadProjectPhoto(project: number, _: FieldState, data: FormData): Promise<FieldState> {
  await requireUser("staff");
  const photo = data.get("photo");
  if (!valid(project) || !(photo instanceof File) || !photo.name || photo.size > 3 * 1024 * 1024) return { message: "Choose a JPEG, PNG or WebP photo up to 3 MB." };
  const body = new FormData();
  body.set("photo", photo);
  if (text(data, "caption")) body.set("caption", text(data, "caption"));
  if (/^\d{1,15}$/.test(text(data, "task"))) body.set("task_id", text(data, "task"));
  body.set("customer_visible", data.get("customer_visible") === "on" ? "1" : "0");
  try {
    await crmApi(`/projects/${project}/photos`, { method: "POST", body });
  } catch (error) { return failure(error, "The photo could not be uploaded. Try again."); }
  revalidatePath(`/admin/projects/${project}`);
  revalidatePath(`/portal/projects/${project}`);
  return { saved: true, message: "Photo added." };
}

export async function shareProjectPhoto(project: number, photo: number, caption: string | null, share: boolean): Promise<FieldState> {
  await requireUser("staff");
  if (!valid(project) || !valid(photo) || typeof share !== "boolean") return { message: "Invalid photo." };
  try {
    await crmApi(`/projects/${project}/photos/${photo}`, { method: "PATCH", body: { caption, customer_visible: share } });
  } catch (error) { return failure(error, "The photo could not be updated. Try again."); }
  revalidatePath(`/admin/projects/${project}`);
  revalidatePath(`/portal/projects/${project}`);
  return { saved: true };
}

export async function deleteProjectPhoto(project: number, photo: number, _: FieldState, data: FormData): Promise<FieldState> {
  await requireUser("staff");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/projects/${project}/photos/${photo}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The photo could not be deleted. Try again."); }
  revalidatePath(`/admin/projects/${project}`);
  revalidatePath(`/portal/projects/${project}`);
  return { saved: true };
}

export async function signProject(area: "staff" | "portal", project: number, _: FieldState, data: FormData): Promise<FieldState> {
  if (area === "portal") await requirePortal("projects");
  else await requireUser("staff");
  if (!valid(project)) return { message: "Invalid project." };
  const task = text(data, "task");
  const body = {
    name: text(data, "name"), signature: text(data, "signature"), notes: text(data, "notes") || null,
    task_id: /^\d{1,15}$/.test(task) ? Number(task) : null, agree: data.get("agree") === "on",
  };
  try {
    await crmApi(area === "portal" ? `/portal/projects/${project}/signoffs` : `/projects/${project}/signoffs`, { method: "POST", body });
  } catch (error) { return failure(error, "The sign-off could not be saved. Try again."); }
  revalidatePath(`/admin/projects/${project}`);
  revalidatePath(`/portal/projects/${project}`);
  return { saved: true, message: "Signed. Thank you." };
}

export async function uploadProjectFile(project: number, _: FieldState, data: FormData): Promise<FieldState> {
  await requireUser("staff");
  const file = data.get("file");
  if (!valid(project) || !(file instanceof File) || !file.name || file.size > 10 * 1024 * 1024) return { message: "Choose a PDF, photo, Word, Excel or text file up to 10 MB." };
  const body = new FormData();
  body.set("file", file);
  body.set("customer_visible", data.get("customer_visible") === "on" ? "1" : "0");
  try {
    await crmApi(`/projects/${project}/files`, { method: "POST", body });
  } catch (error) { return failure(error, "The file could not be uploaded. Try again."); }
  revalidatePath(`/admin/projects/${project}`);
  revalidatePath("/portal/files");
  return { saved: true, message: "File attached." };
}
