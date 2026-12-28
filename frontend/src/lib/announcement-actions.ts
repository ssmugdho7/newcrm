"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requireAdmin } from "./api";
import type { AnnouncementActionState } from "./announcements";

function failure(error: unknown): AnnouncementActionState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
    if (error.status === 403) return { message: "Only administrators can change announcements." };
    if (error.status === 404) return { message: "This announcement no longer exists." };
  }
  return { message: "The announcement could not be saved. Try again." };
}

function refresh() {
  revalidatePath("/admin", "layout");
  revalidatePath("/portal", "layout");
}

const validId = (id: number) => Number.isSafeInteger(id) && id > 0;

/** Hides an announcement for the signed-in person. The API checks it is meant for them. */
export async function dismissAnnouncement(id: number): Promise<AnnouncementActionState> {
  if (!validId(id)) return { message: "Invalid announcement." };
  try {
    await crmApi(`/announcements/${id}/dismiss`, { method: "POST" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect("/sign-in");
    return { message: "It could not be dismissed. Try again." };
  }
  refresh();
  return { saved: true };
}

/** Creates (id null) or updates an announcement. Administrators only; the API cleans the HTML. */
export async function saveAnnouncement(id: number | null, _: AnnouncementActionState, data: FormData): Promise<AnnouncementActionState> {
  await requireAdmin();
  if (id !== null && !validId(id)) return { message: "Invalid announcement." };
  const name = typeof data.get("name") === "string" ? String(data.get("name")).trim() : "";
  const body = {
    name,
    message: String(data.get("message") ?? ""),
    show_to_staff: data.get("show_to_staff") === "on",
    show_to_customers: data.get("show_to_customers") === "on",
    show_author: data.get("show_author") === "on",
  };
  if (!name) return { message: "Give the announcement a title.", fields: { name: ["Give the announcement a title."] } };
  if (!body.show_to_staff && !body.show_to_customers) return { message: "Choose who sees it: staff, customers or both.", fields: { show_to_staff: ["Choose who sees it: staff, customers or both."] } };
  try {
    await crmApi(id === null ? "/announcements" : `/announcements/${id}`, { method: id === null ? "POST" : "PATCH", body });
  } catch (error) {
    return failure(error);
  }
  refresh();
  redirect("/admin/announcements");
}

export async function deleteAnnouncement(id: number, _: AnnouncementActionState, data: FormData): Promise<AnnouncementActionState> {
  await requireAdmin();
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/announcements/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  redirect("/admin/announcements");
}
