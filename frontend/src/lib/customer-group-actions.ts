"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, getT, requirePermission } from "./api";

export type GroupState = { saved?: boolean; message?: string; fields?: Record<string, string[]> };

function failure(error: unknown): GroupState {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the highlighted fields.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You do not have permission to make this change." };
  if (error instanceof ApiError && error.status === 404) return { message: "This record is unavailable. Refresh and try again." };
  return { message: "Unable to save your changes. Try again." };
}

const ids = (form: FormData, key: string) => form.getAll(key).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);

function refresh() {
  revalidatePath("/admin/customers", "layout");
}

export async function saveAssignments(customer: number, _: GroupState, form: FormData): Promise<GroupState> {
  await requirePermission("customers.manage");
  try {
    await crmApi(`/customers/${customer}/assignments`, { method: "PUT", body: { group_ids: ids(form, "group_ids"), manager_ids: ids(form, "manager_ids") } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { saved: true, message: "Account managers and groups saved." };
}

export async function saveGroup(id: number | null, _: GroupState, form: FormData): Promise<GroupState> {
  await requirePermission("customers.manage");
  const name = String(form.get("name") ?? "").trim();
  try {
    await crmApi(id ? `/customer-groups/${id}` : "/customer-groups", { method: id ? "PUT" : "POST", body: { name } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { saved: true, message: id ? "Group renamed." : (await getT())("Group \"{name}\" added.", { name }) };
}

export async function deleteGroup(id: number, _: GroupState, form: FormData): Promise<GroupState> {
  await requirePermission("customers.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/customer-groups/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { saved: true };
}
