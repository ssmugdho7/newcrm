"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, getT, requireAdmin, requireUser } from "./api";
import type { CustomFieldRecord } from "./custom-fields";

export type FieldState = { saved?: boolean; message?: string; fields?: Record<string, string[]> };

function failure(error: unknown): FieldState {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have permission to change this." };
  if (error instanceof ApiError && error.status === 404) return { message: "This is no longer available. Refresh the page." };
  return { message: "That didn't save. Try again." };
}

/** Sends only the fields that changed. The API checks each one and who may edit the record. */
export async function saveFieldValues(type: CustomFieldRecord, id: number, values: Record<string, string | string[]>): Promise<FieldState> {
  await requireUser("staff");
  try {
    await crmApi("/custom-field-values", { method: "PUT", body: { record_type: type, record_id: id, values } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin", "layout");
  return { saved: true };
}

export async function revealFieldValue(field: number, record: number): Promise<{ value?: string; message?: string }> {
  await requireUser("staff");
  try {
    const result = await crmApi<{ data: { value: string } }>(`/custom-fields/${field}/reveal`, { method: "POST", body: { record_id: record } });
    return { value: result.data.value };
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) return { message: "Too many at once. Wait a minute." };
    return { message: "Unable to show this value." };
  }
}

export async function saveFieldDefinition(id: number | null, _: FieldState, form: FormData): Promise<FieldState> {
  await requireAdmin();
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const on = (name: string) => form.get(name) === "on";
  const options = text("options").split("\n").map((line) => line.trim()).filter(Boolean);
  const body = { name: text("name"), options, customer_visible: on("customer_visible"), sensitive: on("sensitive"), hidden: on("hidden") };
  try {
    if (id) await crmApi(`/custom-fields/${id}`, { method: "PATCH", body: { ...body, position: Number(text("position")) || 0 } });
    else await crmApi("/custom-fields", { method: "POST", body: { ...body, record_type: text("record_type"), type: text("type") } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin", "layout");
  return { saved: true, message: id ? "Field saved." : (await getT())("\"{name}\" added.", { name: String(body.name) }) };
}
