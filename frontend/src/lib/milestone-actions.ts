"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePermission } from "./api";
import type { DeliveryState } from "./delivery-actions";

function refresh(project: number) {
  for (const path of [`/admin/projects/${project}`, `/portal/projects/${project}`, "/admin/trash"]) revalidatePath(path);
}

export async function saveMilestone(project: number, milestone: number | null, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  try {
    await crmApi(`/projects/${project}/milestones${milestone ? `/${milestone}` : ""}`, {
      method: milestone ? "PUT" : "POST",
      body: {
        name: form.get("name"),
        due_on: form.get("due_on"),
        starts_on: form.get("starts_on") || null,
        description: form.get("description") || null,
        status: form.get("status"),
        client_visible: form.has("client_visible"),
      },
    });
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: "Check the highlighted fields.", fields: error.fields };
    if (error instanceof ApiError && error.status === 404) return { message: "This milestone or project is unavailable." };
    return { message: "Milestone could not be saved. Please try again." };
  }
  refresh(project);
  return { saved: true, message: milestone ? "Milestone updated." : "Milestone created." };
}

export async function deleteMilestone(project: number, milestone: number, _: DeliveryState, form: FormData): Promise<DeliveryState> {
  await requirePermission("projects.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to confirm." };
  try {
    await crmApi(`/projects/${project}/milestones/${milestone}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch {
    return { message: "Milestone could not be moved to Trash. Refresh and try again." };
  }
  refresh(project);
  return { saved: true };
}
