"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePermission, requireUser } from "./api";
import { fileId, type CustomerFileState } from "./customer-files";

function errorState(error: unknown): CustomerFileState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields)[0]?.[0] ?? "Check the upload fields." };
    if (error.status === 403 || error.status === 404) return { message: "This file is unavailable to you." };
    if (error.status === 409) return { message: "The stored file is unavailable. Contact an administrator." };
    if (error.status === 429) return { message: "Too many uploads. Wait a minute and try again." };
  }
  return { message: "Your file change could not be saved. Try again." };
}

function refresh() {
  for (const path of ["/admin/files", "/portal/files", "/admin/trash"]) revalidatePath(path);
}

export async function uploadCustomerFile(accountId: number | null, _: CustomerFileState, data: FormData): Promise<CustomerFileState> {
  if (accountId === null) await requireUser("customer");
  else {
    await requirePermission("files.manage");
    if (fileId(accountId) === null) return { message: "Choose a valid account." };
  }
  const file = data.get("file");
  if (!(file instanceof File) || !file.name || file.size > 10 * 1024 * 1024) {
    return { message: "Choose a PDF, photo, Word, Excel or text file up to 10 MB." };
  }
  const body = new FormData();
  body.set("file", file);
  if (accountId !== null) {
    body.set("customer_account_id", String(accountId));
    body.set("customer_visible", data.get("customer_visible") === "yes" ? "1" : "0");
  }
  try {
    await crmApi("/files", { method: "POST", body });
  } catch (error) {
    return errorState(error);
  }
  refresh();
  return { saved: true };
}

export async function addCustomerFileLink(accountId: number, _: CustomerFileState, data: FormData): Promise<CustomerFileState> {
  await requirePermission("files.manage");
  if (fileId(accountId) === null) return { message: "Choose a valid account." };
  try {
    await crmApi("/files/links", { method: "POST", body: { customer_account_id: accountId, name: String(data.get("name") ?? ""), link_url: String(data.get("link_url") ?? ""), customer_visible: data.get("customer_visible") === "yes" } });
  } catch (error) {
    return errorState(error);
  }
  refresh();
  return { saved: true };
}

export async function changeCustomerSharing(id: number, _: CustomerFileState, data: FormData): Promise<CustomerFileState> {
  await requirePermission("files.manage");
  const who = String(data.get("who") ?? "");
  if (fileId(id) === null || !["nobody", "everyone", "some"].includes(who)) return { message: "Choose who can see this file." };
  const contacts = who === "some" ? data.getAll("contact").map(fileId).filter((contact) => contact !== null) : [];
  if (who === "some" && !contacts.length) return { message: "Tick at least one contact." };
  try {
    await crmApi(`/files/${id}/sharing`, { method: "PATCH", body: { customer_visible: who === "everyone", contact_ids: contacts } });
  } catch (error) {
    return errorState(error);
  }
  refresh();
  return { saved: true };
}

export async function deleteCustomerFile(id: number, administrator: boolean, _: CustomerFileState, data: FormData): Promise<CustomerFileState> {
  if (administrator) await requirePermission("files.manage");
  else await requireUser("customer");
  if (fileId(id) === null) return { message: "Invalid file." };
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/files/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return errorState(error);
  }
  refresh();
  return { saved: true };
}

export async function restoreCustomerFile(id: number): Promise<CustomerFileState> {
  await requireUser("customer");
  if (fileId(id) === null) return { message: "Invalid file." };
  try {
    await crmApi(`/files/trash/${id}/restore`, { method: "POST" });
  } catch (error) {
    return errorState(error);
  }
  refresh();
  return { saved: true };
}
