"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import { ApiError, crmApi, requirePermission } from "./api";
import type { KbActionState, KbArticle, KbGroup, KbList } from "./knowledge-base";

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};

const problems = {
  article: { gone: "This article no longer exists.", failed: "The article could not be saved. Try again." },
  group: { gone: "This group no longer exists.", failed: "The group could not be saved. Try again." },
} as const;

function failure(error: unknown, what: keyof typeof problems): KbActionState {
  if (error instanceof ApiError) {
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the fields and try again.", fields: error.fields };
    if (error.status === 403) return { message: "You do not have permission to change the knowledge base." };
    if (error.status === 404) return { message: problems[what].gone };
  }
  return { message: problems[what].failed };
}

function refresh() {
  revalidatePath("/admin/knowledge-base", "layout");
  revalidatePath("/knowledge-base", "layout");
  revalidatePath("/portal/help", "layout");
}

/** Published articles by words in them, to send a customer the link. */
export async function searchArticles(query: string) {
  await requirePermission("knowledge_base.view");
  try {
    const { data, meta } = await crmApi<KbList>(`/knowledge-base?${new URLSearchParams({ visibility: "public", q: query.trim().slice(0, 100) })}`);
    return { data: data.map(({ id, subject, excerpt, slug, updated_at }) => ({ id, name: subject, message: excerpt, slug, updated_at })), meta, can_manage: false };
  } catch { return { error: "The articles could not be loaded. Try again." }; }
}

/** Creates (id null) or updates an article. The API cleans the HTML and checks the grant. */
export async function saveArticle(id: number | null, _: KbActionState, data: FormData): Promise<KbActionState> {
  await requirePermission("knowledge_base.manage");
  if (id !== null && (!Number.isSafeInteger(id) || id < 1)) return { message: "Invalid article." };
  const body = {
    subject: text(data, "subject"),
    knowledge_base_group_id: Number(text(data, "knowledge_base_group_id")) || 0,
    body: String(data.get("body") ?? ""),
    active: data.get("active") === "on",
    staff_only: data.get("staff_only") === "on",
  };
  if (!body.subject) return { message: "Give the article a title.", fields: { subject: ["Give the article a title."] } };
  if (!body.knowledge_base_group_id) return { message: "Pick a group.", fields: { knowledge_base_group_id: ["Pick a group."] } };
  let saved: KbArticle;
  try {
    saved = (await crmApi<{ data: KbArticle }>(id === null ? "/knowledge-base/articles" : `/knowledge-base/articles/${id}`, { method: id === null ? "POST" : "PATCH", body })).data;
  } catch (error) {
    return failure(error, "article");
  }
  refresh();
  redirect(`/admin/knowledge-base/${saved.id}`);
}

export async function deleteArticle(id: number, _: KbActionState, data: FormData): Promise<KbActionState> {
  await requirePermission("knowledge_base.manage");
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/knowledge-base/articles/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error, "article");
  }
  refresh();
  redirect("/admin/knowledge-base");
}

/** Creates (id null) or updates a group. */
export async function saveGroup(id: number | null, _: KbActionState, data: FormData): Promise<KbActionState> {
  await requirePermission("knowledge_base.manage");
  const body: Record<string, unknown> = {
    name: text(data, "name"),
    description: text(data, "description") || null,
    color: /^#[0-9a-fA-F]{6}$/.test(text(data, "color")) ? text(data, "color") : null,
    active: data.get("active") === "on",
  };
  const position = text(data, "position");
  if (/^\d{1,6}$/.test(position)) body.position = Number(position);
  try {
    await crmApi<{ data: KbGroup }>(id === null ? "/knowledge-base/groups" : `/knowledge-base/groups/${id}`, { method: id === null ? "POST" : "PATCH", body });
  } catch (error) {
    return failure(error, "group");
  }
  refresh();
  return { saved: true, message: id === null ? "Group added." : "Group saved." };
}

export async function deleteGroup(id: number, _: KbActionState, data: FormData): Promise<KbActionState> {
  await requirePermission("knowledge_base.manage");
  const confirmation = data.get("confirmation");
  if (confirmation !== "DELETE") return { message: "Type DELETE exactly as shown." };
  try {
    await crmApi(`/knowledge-base/groups/${id}`, { method: "DELETE", body: { confirmation } });
  } catch (error) {
    return failure(error, "group");
  }
  refresh();
  return { saved: true, message: "Group deleted." };
}
