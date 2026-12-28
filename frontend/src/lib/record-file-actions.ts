"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePermission, requireUser } from "./api";

export type RecordFileType = "agreement" | "sales-document" | "expense" | "lead" | "task" | "note";
type RecordFileState = { message?: string; saved?: boolean };

const pages: Record<RecordFileType, string> = { agreement: "/admin/agreements", "sales-document": "/admin/sales", expense: "/admin/expenses", lead: "/admin/leads", task: "/admin/tasks", note: "/admin/notes" };
/** Files on leads, tasks and notes belong to whoever works on them. The rest are sales papers. */
const mayTouch = (type: RecordFileType) => type === "lead" || type === "task" || type === "note" ? requireUser("staff") : requirePermission("sales.manage");
const maxBytes = 10 * 1024 * 1024;
const valid = (type: string, id: number): type is RecordFileType => type in pages && Number.isSafeInteger(id) && id > 0;

function failure(error: unknown, fallback: string): RecordFileState {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? fallback };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have permission to change these files." };
  if (error instanceof ApiError && error.status === 409) return { message: error.reason || fallback };
  if (error instanceof ApiError && error.status === 429) return { message: "Too many uploads in a row. Wait a minute and try again." };
  return { message: fallback };
}

function refresh(type: RecordFileType, id: number) {
  revalidatePath(`${pages[type]}/${id}`);
  if (type === "agreement") for (const page of ["contracts", "proposals"]) revalidatePath(`/admin/${page}/${id}`);
  revalidatePath("/portal/files");
  revalidatePath("/admin/trash");
}

/** Attach a file to a contract, proposal, estimate, invoice, expense, lead, task or note. The API checks access, type and size. */
export async function uploadRecordFile(type: RecordFileType, id: number, _: RecordFileState, data: FormData): Promise<RecordFileState> {
  await mayTouch(type);
  const file = data.get("file");
  if (!valid(type, id) || !(file instanceof File) || !file.name || file.size === 0) return { message: "Choose a file to upload." };
  if (file.size > maxBytes) return { message: "Choose a file up to 10 MB." };
  const body = new FormData();
  body.set("file", file);
  if (data.get("customer_visible") === "on") body.set("customer_visible", "1");
  if (type === "agreement" && data.get("label")) body.set("label", String(data.get("label")));
  try {
    await crmApi(`/records/${type}/${id}/files`, { method: "POST", body });
  } catch (error) { return failure(error, "The file could not be uploaded. Try again."); }
  refresh(type, id);
  return { saved: true, message: "File added." };
}

/** Shares an attachment of a contract or proposal with the customer or stops, and says what it is. */
export async function changeRecordFile(id: number, file: number, change: { label?: string | null; customer_visible?: boolean }): Promise<RecordFileState> {
  await requirePermission("sales.manage");
  if (!valid("agreement", id) || !Number.isSafeInteger(file)) return { message: "That file can't be changed." };
  try {
    await crmApi(`/records/agreement/${id}/files/${file}`, { method: "PATCH", body: { ...("label" in change ? { label: change.label } : {}), ...("customer_visible" in change ? { customer_visible: change.customer_visible } : {}) } });
  } catch (error) { return failure(error, "The file could not be changed. Try again."); }
  refresh("agreement", id);
  return { saved: true };
}

/** Move an attachment to Trash after DELETE is typed. */
export async function deleteRecordFile(type: RecordFileType, id: number, file: number, _: RecordFileState, data: FormData): Promise<RecordFileState> {
  await mayTouch(type);
  if (!valid(type, id) || !Number.isSafeInteger(file)) return { message: "That file can't be removed." };
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/records/${type}/${id}/files/${file}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) { return failure(error, "The file could not be removed. Try again."); }
  refresh(type, id);
  return { saved: true };
}
