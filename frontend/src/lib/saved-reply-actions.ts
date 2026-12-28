"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requireAdmin, requireUser } from "./api";
import type { SavedReplyPage, SavedReplyState } from "./saved-replies";

/** Search for the picker on a ticket. Staff only; the API checks again. */
export async function searchSavedReplies(query: string, page = 1): Promise<SavedReplyPage | { error: string }> {
  await requireUser("staff");
  const params = new URLSearchParams({ page: String(Number.isSafeInteger(page) && page > 0 ? page : 1) });
  const q = typeof query === "string" ? query.trim().slice(0, 100) : "";
  if (q) params.set("q", q);
  try {
    return await crmApi<SavedReplyPage>(`/support/predefined-replies?${params}`);
  } catch {
    return { error: "Saved replies could not be loaded. Try again." };
  }
}

function failure(error: unknown): SavedReplyState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
    if (error.status === 403) return { message: "Only administrators can change saved replies." };
    if (error.status === 404) return { message: "This saved reply no longer exists." };
  }
  return { message: "The saved reply could not be saved. Try again." };
}

/** Creates (id null) or updates a saved reply. Administrators only. */
export async function saveSavedReply(id: number | null, _: SavedReplyState, data: FormData): Promise<SavedReplyState> {
  await requireAdmin();
  if (id !== null && (!Number.isSafeInteger(id) || id < 1)) return { message: "Invalid saved reply." };
  const name = String(data.get("name") ?? "").trim();
  const message = String(data.get("message") ?? "").trim();
  if (!name) return { message: "Give the reply a name.", fields: { name: ["Give the reply a name."] } };
  if (!message) return { message: "Write the reply.", fields: { message: ["Write the reply."] } };
  try {
    await crmApi(id === null ? "/support/predefined-replies" : `/support/predefined-replies/${id}`, { method: id === null ? "POST" : "PATCH", body: { name, message } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/support/replies");
  return { saved: true, message: id === null ? "Saved reply added." : "Saved reply updated." };
}

export async function deleteSavedReply(id: number, _: SavedReplyState, data: FormData): Promise<SavedReplyState> {
  await requireAdmin();
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/support/predefined-replies/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/support/replies");
  return { saved: true, message: "Saved reply deleted." };
}
