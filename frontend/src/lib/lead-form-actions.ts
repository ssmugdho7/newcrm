"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError, crmApi, requireAdmin } from "./api";
import { chosenIds } from "./chosen-ids";
import { formKeyPattern, type LeadFormRecord, type LeadFormState } from "./lead-forms";

const optionalFields = ["email", "phone", "company", "title", "website", "address", "city", "state", "zip", "country", "description"];

function failure(error: unknown): LeadFormState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields)[0]?.[0] ?? "Check the highlighted fields.", fields: error.fields };
    if (error.status === 404) return { message: "This form is no longer available." };
    if (error.status === 403) return { message: "Only administrators can change lead forms." };
    if (error.status === 429) return { message: "Too many attempts. Wait a minute and try again." };
  }
  return { message: "The form could not be saved. Try again." };
}

function text(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function formBody(data: FormData, creating: boolean) {
  // Each optional field is "off", "optional" or "required".
  const fields = optionalFields.flatMap((name) => {
    const mode = data.get(`field_${name}`);
    return mode === "optional" || mode === "required" ? [{ name, required: mode === "required" }] : [];
  });
  return {
    name: text(data, "name"),
    source: text(data, "source"),
    status: text(data, "status"),
    assignee_ids: chosenIds(data, "assignee_ids"),
    fields,
    submit_label: text(data, "submit_label") || "Send",
    success_message: text(data, "success_message") || "Thank you. We will be in touch soon.",
    notify: data.get("notify") === "on",
    allow_duplicates: data.get("allow_duplicates") === "on",
    is_active: data.get("is_active") === "on",
    // The channel is chosen once, when the route is created.
    ...(creating ? { channel: text(data, "channel") === "facebook" ? "facebook" : "web" } : {}),
    facebook_form_id: text(data, "facebook_form_id") || null,
  };
}

export async function saveLeadForm(id: number | null, _: LeadFormState, data: FormData): Promise<LeadFormState> {
  await requireAdmin();
  if (id !== null && (!Number.isSafeInteger(id) || id < 1)) return { message: "This form is no longer available." };
  let saved: LeadFormRecord;
  try {
    saved = (await crmApi<{ data: LeadFormRecord }>(id ? `/lead-forms/${id}` : "/lead-forms", { method: id ? "PATCH" : "POST", body: formBody(data, id === null) })).data;
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/lead-forms");
  if (id === null) redirect(`/admin/lead-forms/${saved.id}`);
  revalidatePath(`/admin/lead-forms/${id}`);
  return { saved: true, message: "Form saved." };
}

export async function deleteLeadForm(id: number, _: LeadFormState, data: FormData): Promise<LeadFormState> {
  await requireAdmin();
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/lead-forms/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/lead-forms");
  redirect("/admin/lead-forms");
}

/** A visitor submits a public form. No session is used or needed. */
export async function submitLeadForm(key: string, _: LeadFormState, data: FormData): Promise<LeadFormState> {
  if (!formKeyPattern.test(key)) return { message: "This form is not available." };
  const body: Record<string, string> = {};
  for (const name of ["name", "company_website", ...optionalFields]) {
    const value = text(data, name);
    if (value) body[name] = value;
  }
  try {
    const { data: result } = await crmApi<{ data: { message: string } }>(`/public/lead-forms/${key}`, { method: "POST", body, authenticated: false });
    return { saved: true, message: result.message };
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) return { message: "Check the highlighted fields and try again.", fields: error.fields };
    if (error instanceof ApiError && error.status === 404) return { message: "This form is no longer taking submissions." };
    if (error instanceof ApiError && error.status === 429) return { message: "Too many submissions. Wait a minute and try again." };
    return { message: "Your details could not be sent. Try again." };
  }
}
