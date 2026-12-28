"use server";

import { revalidatePath } from "@/platform/cache";
import { redirect } from "@/platform/navigation";
import type { RelatedKind } from "./delivery";
import { ApiError, crmApi, getT, requireUser } from "./api";

export type TaskActionState = { message?: string; saved?: boolean };

function failure(error: unknown): TaskActionState {
  if (error instanceof ApiError) {
    if (error.status === 401) redirect("/admin/sign-in");
    if (error.status === 422) return { message: Object.values(error.fields).flat()[0] ?? "Check the details and try again." };
    if (error.status === 403) return { message: "You do not have permission to make this change." };
    if (error.status === 404) return { message: "This record is unavailable. Refresh and try again." };
  }
  return { message: "Unable to save your changes. Try again." };
}

const text = (form: FormData, name: string) => { const value = form.get(name); return typeof value === "string" ? value.trim() : ""; };
const refresh = () => { for (const path of ["/admin/projects", "/admin/tasks", "/portal"]) revalidatePath(path, "layout"); };

/** To another status, from the list, the board or the task's page. */
export async function moveTask(id: number, status: string): Promise<TaskActionState> {
  await requireUser("staff");
  try {
    await crmApi(`/tasks/${Number(id)}/status`, { method: "PATCH", body: { status } });
  } catch (error) { return failure(error); }
  refresh();
  return { saved: true };
}

export async function setTaskPriority(id: number, priority: string): Promise<TaskActionState> {
  await requireUser("staff");
  return inBulk({ ids: [Number(id)], priority });
}

/** Changes the chosen tasks. Only what was filled in is sent. */
export async function changeTasks(ids: number[], _: TaskActionState, form: FormData): Promise<TaskActionState> {
  await requireUser("staff");
  const people = form.getAll("assignee_ids").map(Number).filter(Boolean), tags = text(form, "tags").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 20);
  const body = {
    ...(text(form, "status") ? { status: text(form, "status") } : {}), ...(text(form, "priority") ? { priority: text(form, "priority") } : {}), ...(text(form, "due_on") ? { due_on: text(form, "due_on") } : {}),
    ...(text(form, "billable") ? { billable: text(form, "billable") === "yes" } : {}), ...(Number(text(form, "project_milestone_id")) ? { project_milestone_id: Number(text(form, "project_milestone_id")) } : {}),
    ...(people.length ? { assignee_ids: people } : {}), ...(tags.length ? { tags } : {}),
  };
  if (!Object.keys(body).length) return { message: "Choose what to change." };
  return inBulk({ ids: ids.slice(0, 500), ...body });
}

export async function deleteTasks(ids: number[], _: TaskActionState, form: FormData): Promise<TaskActionState> {
  await requireUser("staff");
  if (form.get("confirmation") !== "DELETE") return { message: "Type DELETE exactly to continue." };
  const result = await inBulk({ ids: ids.slice(0, 500), delete: true, confirmation: "DELETE" });
  revalidatePath("/admin/trash");
  return result;
}

async function inBulk(body: Record<string, unknown>): Promise<TaskActionState> {
  let kept: number;
  try {
    ({ data: { kept } } = await crmApi<{ data: { changed: number; kept: number } }>("/tasks/bulk", { method: "POST", body }));
  } catch (error) { return failure(error); }
  refresh();
  if (kept) return { message: (await getT())(kept === 1 ? "1 task stayed as it was: you may not change it that way, or a date, milestone or person doesn't fit it." : "{count} tasks stayed as they were: you may not change them that way, or a date, milestone or person doesn't fit them.", { count: kept }) };
  return { saved: true };
}

/** Another task like this one, with the parts that were ticked. Opens the copy. */
export async function copyTask(id: number, _: TaskActionState, form: FormData): Promise<TaskActionState> {
  await requireUser("staff");
  let copy: number;
  try {
    ({ data: { id: copy } } = await crmApi<{ data: { id: number } }>(`/tasks/${Number(id)}/copy`, { method: "POST", body: {
      name: text(form, "name"), status: text(form, "status") || "not_started", starts_on: text(form, "starts_on") || null, due_on: text(form, "due_on") || null,
      ...Object.fromEntries(["assignees", "followers", "checklist", "tags"].map((part) => [part, form.get(part) === "on"])),
    } }));
  } catch (error) { return failure(error); }
  refresh();
  redirect(`/admin/tasks/${copy}?saved=copy`);
}

const places: Record<RelatedKind, { path: string; name: (row: Row) => string }> = {
  project: { path: "/projects?", name: (row) => row.name! }, customer: { path: "/customers?", name: (row) => row.name! }, lead: { path: "/leads?", name: (row) => [row.name, row.company].filter(Boolean).join(" · ") },
  contract: { path: "/agreements?kind=contract&", name: (row) => [row.number, row.title].filter(Boolean).join(" · ") }, proposal: { path: "/agreements?kind=proposal&", name: (row) => [row.number, row.title].filter(Boolean).join(" · ") },
  estimate: { path: "/sales/documents?kind=estimate&", name: (row) => [row.number, row.title].filter(Boolean).join(" · ") }, invoice: { path: "/sales/documents?kind=invoice&", name: (row) => [row.number, row.title].filter(Boolean).join(" · ") }, credit_note: { path: "/sales/documents?kind=credit_note&", name: (row) => [row.number, row.title].filter(Boolean).join(" · ") },
  ticket: { path: "/support/tickets?", name: (row) => `#${row.id} ${row.subject}` }, expense: { path: "/expenses?", name: (row) => row.title! },
};
type Row = { id: number; name?: string; title?: string; subject?: string; number?: string; company?: string | null };

/** Records whose name holds these words, to tie a task to. The API leaves out what this person may not open. */
export async function findRelated(kind: RelatedKind, words: string): Promise<{ id: number; name: string }[]> {
  await requireUser("staff");
  if (!Object.hasOwn(places, kind)) return [];
  const { path, name } = places[kind];
  try {
    const { data } = await crmApi<{ data: Row[] }>(`${path}${new URLSearchParams({ q: words.trim().slice(0, 100) })}`);
    return data.slice(0, 8).map((row) => ({ id: row.id, name: name(row) }));
  } catch { return []; }
}
