"use server";

import { revalidatePath } from "@/platform/cache";
import { ApiError, crmApi, requirePermission } from "./api";
import { parseCents } from "./sales";

/** Milestones of a contract, and the invoices and estimates that belong to it. The API checks who may open the contract. */
export type WorkState = { saved?: boolean; message?: string; fields?: Record<string, string[]> };

function failure(error: unknown): WorkState {
  if (error instanceof ApiError && error.status === 409) return { message: error.reason || "This changed meanwhile. Reload and try again." };
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have access to contracts and proposals." };
  if (error instanceof ApiError && error.status === 404) return { message: "This is no longer available. Refresh the page." };
  return { message: "The change could not be saved. Try again." };
}

async function change(agreement: number, path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", body: Record<string, unknown>): Promise<WorkState> {
  await requirePermission("sales.manage");
  try {
    await crmApi(`/agreements/${agreement}/${path}`, { method, body });
  } catch (error) { return failure(error); }
  revalidatePath(`/admin/contracts/${agreement}`);
  return { saved: true };
}

export async function saveMilestone(agreement: number, milestone: number | null, _: WorkState, data: FormData): Promise<WorkState> {
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const amount = text("amount") ? parseCents(text("amount")) : null;
  if (text("amount") && amount === null) return { message: "Enter an amount, like 12500.00." };
  return change(agreement, milestone ? `milestones/${milestone}` : "milestones", milestone ? "PATCH" : "POST", {
    name: text("name"), due_on: /^\d{4}-\d{2}-\d{2}$/.test(text("due_on")) ? text("due_on") : null, amount_cents: amount, notes: text("notes") || null,
  });
}

export async function tickMilestone(agreement: number, milestone: number, done: boolean): Promise<WorkState> {
  return change(agreement, `milestones/${milestone}`, "PATCH", { done });
}

export async function deleteMilestone(agreement: number, milestone: number, _: WorkState, data: FormData): Promise<WorkState> {
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  return change(agreement, `milestones/${milestone}`, "DELETE", { confirmation: "DELETE" });
}

export async function linkDocument(agreement: number, document: number, linked: boolean): Promise<WorkState> {
  return change(agreement, `documents/${document}`, "PUT", { linked });
}
