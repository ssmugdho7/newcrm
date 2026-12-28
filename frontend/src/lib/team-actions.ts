"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePermission } from "./api";
import { parseCents } from "./sales";
import type { SecretField, TeamMember } from "./team";

export type TeamState = { message?: string; saved?: boolean; fields?: Record<string, string[]> };
const secrets: SecretField[] = ["tax_id", "bank_routing", "bank_account"];
const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};

export async function saveEmployeeRecord(member: number, revision: number | null, _: TeamState, data: FormData): Promise<TeamState> {
  await requirePermission("hr.manage");
  if (!Number.isSafeInteger(member) || member < 1) return { message: "Invalid team member." };
  const rate = text(data, "pay_rate") ? parseCents(text(data, "pay_rate")) : null;
  if (text(data, "pay_rate") && rate === null) return { message: "Enter the pay rate as an amount, like 32.50.", fields: { pay_rate_cents: ["Enter an amount, like 32.50."] } };
  const body: Record<string, unknown> = {
    revision, job_title: text(data, "job_title") || null, employment_type: text(data, "employment_type"), pay_type: text(data, "pay_type"), pay_rate_cents: rate,
    start_date: text(data, "start_date") || null, end_date: text(data, "end_date") || null, phone: text(data, "phone") || null,
    emergency_contact: text(data, "emergency_contact") || null, address: text(data, "address") || null, bank_name: text(data, "bank_name") || null,
    notes: text(data, "notes") || null, clear: secrets.filter((field) => data.get(`clear_${field}`) === "on"),
  };
  for (const field of secrets) if (text(data, field)) body[field] = text(data, field);
  try {
    await crmApi<{ data: TeamMember }>(`/team/${member}`, { method: "PUT", body });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { message: "These details changed. Reload the page and try again." };
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
    return { message: "The details could not be saved. Try again." };
  }
  revalidatePath("/admin/team");
  revalidatePath(`/admin/team/${member}`);
  return { saved: true, message: "Saved." };
}

/** Shows one full secret value. The API records who looked. */
export async function revealSecret(member: number, field: SecretField): Promise<{ value?: string; message?: string }> {
  await requirePermission("hr.manage");
  if (!Number.isSafeInteger(member) || !secrets.includes(field)) return { message: "Invalid field." };
  try {
    const result = await crmApi<{ data: { value: string } }>(`/team/${member}/reveal`, { method: "POST", body: { field } });
    revalidatePath(`/admin/team/${member}`);
    return { value: result.data.value };
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) return { message: "Too many reveals. Wait a minute." };
    return { message: "It could not be shown. Try again." };
  }
}
