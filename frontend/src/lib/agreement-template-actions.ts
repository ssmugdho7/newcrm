"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, getT, requirePermission } from "./api";
import type { AgreementKind, AgreementTemplate, ContentFormat, MergeField } from "./agreements";

export type TemplateState = { saved?: boolean; message?: string; fields?: Record<string, string[]> };

function failure(error: unknown): TemplateState {
  if (error instanceof ApiError && error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
  if (error instanceof ApiError && error.status === 403) return { message: "You don't have access to change templates." };
  if (error instanceof ApiError && error.status === 404) return { message: "This template no longer exists. Refresh the page." };
  return { message: "That didn't work. Try again." };
}

const kindOf = (value: unknown): AgreementKind => value === "proposal" ? "proposal" : "contract";

/** Adds a template (id null) or saves changes to one, then opens it. */
export async function saveTemplate(id: number | null, _state: TemplateState, form: FormData): Promise<TemplateState> {
  await requirePermission("sales.manage");
  const body = { name: String(form.get("name") ?? "").trim(), content: String(form.get("content") ?? ""), content_format: form.get("content_format") === "html" ? "html" : "text" };
  let saved: { data: AgreementTemplate };
  try {
    saved = await crmApi(id ? `/agreement-templates/${id}` : "/agreement-templates", { method: id ? "PATCH" : "POST", body: id ? body : { ...body, kind: kindOf(form.get("kind")) } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/agreements/templates", "layout");
  redirect(`/admin/agreements/templates/${saved.data.id}?done=saved`);
}

/** Saves the text being written in a contract or proposal as a new template, without leaving the page. */
export async function saveAsTemplate(kind: AgreementKind, name: string, content: string, format: ContentFormat = "text"): Promise<TemplateState> {
  await requirePermission("sales.manage");
  try {
    await crmApi("/agreement-templates", { method: "POST", body: { kind: kindOf(kind), name: name.trim(), content, content_format: format === "html" ? "html" : "text" } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/agreements/templates", "layout");
  return { saved: true, message: (await getT())("Saved as the template “{name}”.", { name: name.trim() }) };
}

/** The full text of one template, for the preview and Insert in the contract editor. */
export async function loadTemplate(id: number): Promise<{ content?: string; format?: ContentFormat; message?: string }> {
  await requirePermission("sales.view");
  if (!Number.isSafeInteger(id) || id < 1) return { message: "This template no longer exists." };
  try {
    const result = await crmApi<{ data: AgreementTemplate }>(`/agreement-templates/${id}`);
    return { content: result.data.content ?? "", format: result.data.content_format === "html" ? "html" : "text" };
  } catch (error) {
    return { message: failure(error).message };
  }
}

export async function deleteTemplate(id: number, _state: TemplateState, form: FormData): Promise<TemplateState> {
  await requirePermission("sales.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/agreement-templates/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/agreements/templates", "layout");
  redirect("/admin/agreements/templates?done=deleted");
}

/** The same from the picker in the contract editor, which stays open. */
export async function removeTemplate(id: number, _state: TemplateState, form: FormData): Promise<TemplateState> {
  await requirePermission("sales.manage");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  try {
    await crmApi(`/agreement-templates/${id}`, { method: "DELETE", body: { confirmation: "DELETE" } });
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/admin/agreements/templates", "layout");
  return { saved: true };
}

/** Templates whose name or text matches, for the picker in the contract editor. */
export async function searchTemplates(kind: AgreementKind, query: string): Promise<{ data: AgreementTemplate[]; canManage: boolean } | { error: string }> {
  await requirePermission("sales.view");
  const params = new URLSearchParams({ kind: kindOf(kind), ...(query.trim() ? { q: query.trim().slice(0, 100) } : {}) });
  try {
    const result = await crmApi<{ data: AgreementTemplate[]; can_manage: boolean }>(`/agreement-templates?${params}`);
    return { data: result.data, canManage: result.can_manage };
  } catch {
    return { error: "Templates could not be loaded. Try again." };
  }
}

/** The merge fields that can go in a contract or proposal, such as {client_company}. */
export async function mergeFields(kind: AgreementKind): Promise<{ data: MergeField[]; can_add: boolean } | { error: string }> {
  await requirePermission("sales.view");
  try {
    return await crmApi<{ data: MergeField[]; can_add: boolean }>(`/agreement-templates/fields?kind=${kindOf(kind)}`);
  } catch {
    return { error: "Fields could not be loaded. Try again." };
  }
}

/** Uploads an image for formatted contract text and returns its address on this site. */
export async function uploadContractImage(form: FormData): Promise<{ url?: string; message?: string }> {
  await requirePermission("sales.manage");
  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return { message: "Choose an image." };
  if (file.size > 5 * 1024 * 1024) return { message: "The image can be at most 5 MB." };
  const body = new FormData();
  body.set("image", file);
  try {
    const result = await crmApi<{ data: { url: string } }>("/agreement-templates/images", { method: "POST", body });
    return /^\/content-images\/[A-Za-z0-9]{40}$/.test(result.data.url) ? { url: result.data.url } : { message: "The image could not be added." };
  } catch (error) {
    return { message: failure(error).message ?? "The image could not be added." };
  }
}
