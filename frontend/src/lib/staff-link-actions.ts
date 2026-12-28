"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireUser } from "./api";
import type { StaffLinkState } from "./staff-links";

function failure(error: unknown): StaffLinkState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the link and try again." };
    if (error.status === 403) return { message: "Only the person who added this link or an administrator can change it." };
    if (error.status === 404) return { message: "This link is no longer here. Reload the page." };
    if (error.status === 429) return { message: "That's a lot of changes at once. Wait a moment and try again." };
  }
  return { message: "That didn't save. Try again." };
}

/** Adds a link, or changes the one given. What was typed comes back with an error, so nothing is lost. */
export async function saveStaffLink(id: number | null, _: StaffLinkState, form: FormData): Promise<StaffLinkState> {
  await requireUser("staff");
  if (id !== null && (!Number.isInteger(id) || id < 1)) return { message: "This link can't be changed." };
  const values = Object.fromEntries(["title", "url", "group", "phone", "email", "tags", "notes", "is_private"].map((name) => [name, String(form.get(name) ?? "").trim()]));
  const { tags, is_private, ...fields } = values;
  try {
    await crmApi(id === null ? "/links" : `/links/${id}`, { method: id === null ? "POST" : "PATCH", body: { ...fields, tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean), is_private: is_private === "yes" } });
  } catch (error) {
    return { ...failure(error), values, stamp: Date.now() };
  }
  revalidatePath("/admin/links");
  return { saved: true, message: id === null ? "Link added." : "Saved.", stamp: Date.now() };
}

export async function deleteStaffLink(id: number, _: StaffLinkState, form: FormData): Promise<StaffLinkState> {
  await requireUser("staff");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/links/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/links");
  return { saved: true };
}
