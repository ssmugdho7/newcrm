"use server";

import { revalidatePath } from "next/cache";
import { ApiError, crmApi, requireAdmin, requirePermission } from "./api";

type MutationState = { message?: string; saved?: boolean };

function refreshRecords() {
  for (const path of ["/admin", "/admin/leads", "/admin/projects", "/admin/tasks", "/admin/support", "/admin/files", "/admin/sales", "/admin/vendor-bills", "/admin/vendor-quotes", "/admin/trash"]) revalidatePath(path);
}

export async function trashLead(id: number, _: MutationState, data: FormData): Promise<MutationState> {
  await requirePermission("leads.delete");
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };

  try {
    await crmApi(`/leads/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { message: "This lead is no longer in the active list." };
    return { message: "The lead could not be moved to Trash. Try again." };
  }
  refreshRecords();
  return { saved: true };
}

export async function restoreRecord(type: string, id: number): Promise<MutationState> {
  await requireAdmin();
  if (!/^[a-z-]+$/.test(type) || !Number.isSafeInteger(id) || id < 1) return { message: "This record is unavailable." };
  try {
    await crmApi(`/trash/${type}/${id}/restore`, { method: "POST" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { message: "This record is no longer in Trash. Refresh the page." };
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "The record could not be restored." };
    return { message: "The record could not be restored. Try again." };
  }
  refreshRecords();
  return { saved: true };
}
