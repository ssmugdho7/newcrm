"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ApiError, crmApi } from "./api";
import { chosenIds } from "./chosen-ids";
import { leadDetails } from "./lead-form";

type FormState = { message?: string; fields?: Record<string, string[]>; saved?: boolean };

function text(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

const problems = {
  lead: { denied: "You can’t change this lead.", gone: "This lead is no longer available." },
  status: { denied: "You can’t change this status.", gone: "This status is no longer available." },
  source: { denied: "You can’t change this source.", gone: "This source is no longer available." },
} as const;

function failure(error: unknown, what: keyof typeof problems = "lead"): FormState {
  if (error instanceof ApiError) {
    if (error.status === 401) redirect("/admin/sign-in");
    if (error.status === 403) return { message: problems[what].denied };
    if (error.status === 404) return { message: problems[what].gone };
    if (error.status === 409) return { message: "That change isn’t allowed. Check the note on the page and try again." };
    if (error.status === 422) return { message: "Review the highlighted fields and try again.", fields: error.fields };
  }
  return { message: "The workspace could not save your changes. Please try again." };
}

export async function updateLeadDetails(id: number, _: FormState, data: FormData): Promise<FormState> {
  if (!Number.isSafeInteger(id) || id < 1) return { message: "This lead is no longer available." };
  const { body, invalidValue } = leadDetails(data);
  if (invalidValue) return { message: "Review the highlighted fields and try again.", fields: { value_cents: ["Enter an amount in dollars, like 12500."] } };
  try {
    await crmApi(`/leads/${id}`, { method: "PATCH", body: { name: text(data, "name"), source: text(data, "source"), ...body } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/admin/leads/${id}`);
  revalidatePath("/admin/leads");
  return { saved: true };
}

/** Sets who a lead is assigned to. Taking yourself off a private lead can hide it from you, so that goes back to the list. */
export async function assignLead(id: number, _: FormState, data: FormData): Promise<FormState> {
  if (!Number.isSafeInteger(id) || id < 1) return { message: "This lead is no longer available." };
  try {
    await crmApi(`/leads/${id}`, { method: "PATCH", body: { assignee_ids: chosenIds(data, "assignee_ids") } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/leads");
  const visible = await crmApi(`/leads/${id}`).then(() => true).catch((error) => !(error instanceof ApiError && error.status === 404));
  if (!visible) redirect("/admin/leads");
  revalidatePath(`/admin/leads/${id}`);
  return { saved: true };
}

export async function addLeadNote(id: number, _: FormState, data: FormData): Promise<FormState> {
  if (!Number.isSafeInteger(id) || id < 1) return { message: "This lead is no longer available." };
  try {
    await crmApi(`/leads/${id}/notes`, { method: "POST", body: { body: text(data, "body") } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/admin/leads/${id}`);
  return { saved: true };
}

export async function saveLeadOption(kind: "statuses" | "sources", id: number | null, _: FormState, data: FormData): Promise<FormState> {
  if (kind !== "statuses" && kind !== "sources") return { message: "Choose a list to change." };
  const path = kind === "statuses" ? "/lead-statuses" : "/lead-sources";
  const body = kind === "statuses"
    ? { name: text(data, "name"), color: text(data, "color"), outcome: text(data, "outcome") }
    : { name: text(data, "name") };
  try {
    await crmApi(id ? `${path}/${id}` : path, { method: id ? "PATCH" : "POST", body });
  } catch (error) {
    return failure(error, kind === "statuses" ? "status" : "source");
  }
  revalidatePath("/admin/lead-settings");
  return { saved: true };
}

export async function removeLeadOption(kind: "statuses" | "sources", id: number, _: FormState, data: FormData): Promise<FormState> {
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  if ((kind !== "statuses" && kind !== "sources") || !Number.isSafeInteger(id)) return { message: "Choose an item to remove." };
  try {
    await crmApi(`${kind === "statuses" ? "/lead-statuses" : "/lead-sources"}/${id}`, { method: "DELETE" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      return { message: kind === "statuses" ? "Move the leads in this status first. Won and Lost can’t be removed." : "Change the source of leads that use it first." };
    }
    return failure(error, kind === "statuses" ? "status" : "source");
  }
  revalidatePath("/admin/lead-settings");
  return { saved: true };
}
