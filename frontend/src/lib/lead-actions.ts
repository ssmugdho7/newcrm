"use server";

import { redirect } from "@/platform/navigation";
import { revalidatePath } from "@/platform/cache";
import { updateLeadStatus } from "./actions";
import { ApiError, crmApi, getT, requireUser } from "./api";
import { fromLocalInput } from "./follow-up";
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

/** Changes who works on a lead. Whoever takes themselves off a lead they can't otherwise see goes back to the list. */
export async function assignLead(id: number, _: FormState, data: FormData): Promise<FormState> {
  if (!Number.isSafeInteger(id) || id < 1) return { message: "This lead is no longer available." };
  try {
    await crmApi(`/leads/${id}`, { method: "PATCH", body: { assignee_ids: data.getAll("assignee_ids").map(Number) } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/leads");
  const gone = await crmApi(`/leads/${id}`).then(() => false, (error) => error instanceof ApiError && error.status === 404);
  if (gone) redirect("/admin/leads");
  revalidatePath(`/admin/leads/${id}`);
  return { saved: true };
}

export async function addLeadNote(id: number, _: FormState, data: FormData): Promise<FormState> {
  if (!Number.isSafeInteger(id) || id < 1) return { message: "This lead is no longer available." };
  const contacted = data.get("contacted") === "on" ? fromLocalInput(text(data, "contacted_at")) ?? new Date().toISOString() : null;
  try {
    await crmApi(`/leads/${id}/notes`, { method: "POST", body: { body: text(data, "body"), contacted_at: contacted } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/admin/leads/${id}`);
  return { saved: true };
}

export async function updateLeadNote(lead: number, note: number, _: FormState, data: FormData): Promise<FormState> {
  try {
    await crmApi(`/lead-notes/${Number(note)}`, { method: "PATCH", body: { body: text(data, "body") } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/admin/leads/${lead}`);
  return { saved: true };
}

export async function deleteLeadNote(lead: number, note: number, _: FormState, data: FormData): Promise<FormState> {
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE to confirm." };
  try {
    await crmApi(`/lead-notes/${Number(note)}`, { method: "DELETE" });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/admin/leads/${lead}`);
  return { saved: true };
}

/** What somebody writes in the lead's history themselves. */
export async function addLeadActivity(id: number, _: FormState, data: FormData): Promise<FormState> {
  try {
    await crmApi(`/leads/${Number(id)}/activity`, { method: "POST", body: { summary: text(data, "summary") } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/admin/leads/${id}`);
  return { saved: true };
}

/** To another column of the board. */
export async function moveLead(id: number, status: string): Promise<FormState> {
  const data = new FormData();
  data.set("status", status);
  return updateLeadStatus(id, {}, data);
}

/** Lost, junk or neither. */
export async function markLead(id: number, change: { status?: "lost"; junk?: boolean }): Promise<FormState> {
  await requireUser("staff");
  try {
    await crmApi(`/leads/${Number(id)}`, { method: "PATCH", body: { ...(change.status === "lost" ? { status: "lost" } : {}), ...(typeof change.junk === "boolean" ? { junk: change.junk } : {}) } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/leads", "layout");
  return { saved: true };
}

/** Changes the chosen leads. Only what was filled in is sent; leads this person can't change are kept and counted. */
export async function changeLeads(ids: number[], _: FormState, data: FormData): Promise<FormState> {
  await requireUser("staff");
  const people = data.getAll("assignee_ids").map(Number).filter(Boolean), tags = text(data, "tags").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 20);
  const contacted = text(data, "last_contacted_at") ? fromLocalInput(text(data, "last_contacted_at")) : null;
  const body = {
    ...(text(data, "status") ? { status: text(data, "status") } : {}), ...(text(data, "source") ? { source: text(data, "source") } : {}), ...(contacted ? { last_contacted_at: contacted } : {}),
    ...(people.length ? { assignee_ids: people } : {}), ...(tags.length ? { tags } : {}),
    ...(text(data, "visibility") ? { is_public: text(data, "visibility") === "public" } : {}), ...(text(data, "junk") ? { junk: text(data, "junk") === "yes" } : {}),
  };
  if (!Object.keys(body).length) return { message: "Choose what to change." };
  return leadsInBulk({ ids: ids.slice(0, 500), ...body });
}

export async function deleteLeads(ids: number[], _: FormState, data: FormData): Promise<FormState> {
  await requireUser("staff");
  if (data.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  const result = await leadsInBulk({ ids: ids.slice(0, 500), delete: true, confirmation: "DELETE" });
  if (result.saved) revalidatePath("/admin/trash");
  return result;
}

export async function deleteLead(id: number, state: FormState, data: FormData): Promise<FormState> {
  const result = await deleteLeads([id], state, data);
  if (result.saved) redirect("/admin/leads?saved=deleted");
  return result;
}

async function leadsInBulk(body: Record<string, unknown>): Promise<FormState> {
  let kept: number;
  try {
    ({ data: { kept } } = await crmApi<{ data: { changed: number; kept: number } }>("/leads/bulk", { method: "POST", body }));
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again." };
    return failure(error);
  }
  revalidatePath("/admin");
  revalidatePath("/admin/leads", "layout");
  if (kept) return { message: (await getT())(kept === 1 ? "1 stayed as it was: you can only look at that lead." : "{count} stayed as they were: you can only look at those leads.", { count: kept }) };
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
